-- SEM IV PORTAL Phase 2A: security correction pass
-- Non-destructive corrective migration for projects that applied 001-004.
-- This does not implement authentication or Edge Functions.

-- Remove ordinary client profile creation and updates.
drop policy if exists "profiles_insert_admin" on public.profiles;
drop policy if exists "profiles_insert_provisioner" on public.profiles;
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
drop policy if exists "profiles_update_denied" on public.profiles;

-- Reapply the profile read policy. Students receive only their own row.
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
on public.profiles
for select
using (
  public.is_admin()
  or (public.is_active_user() and id = auth.uid())
);

-- Inactive users cannot read their own device sessions or activity logs.
drop policy if exists "device_sessions_select_own_or_admin" on public.device_sessions;
create policy "device_sessions_select_own_or_admin"
on public.device_sessions
for select
using (
  public.is_admin()
  or (public.is_active_user() and user_id = auth.uid())
);

drop policy if exists "activity_logs_select_own_or_admin" on public.activity_logs;
create policy "activity_logs_select_own_or_admin"
on public.activity_logs
for select
using (
  public.is_admin()
  or (public.is_active_user() and user_id = auth.uid())
);

-- Keep ordinary student Storage reads disabled. Only admins retain direct
-- Storage object operations; future preview/download delivery is server-side.
drop policy if exists "sem4_resources_authorized_read" on storage.objects;

-- Ensure profile writes remain impossible through normal role-based operations.
-- An ordinary authenticated session has no grantable INSERT/UPDATE policy.
-- Trusted server-side provisioning/account administration may use service-role
-- operations outside RLS only after server-side authorization in a later phase.

create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
set search_path = ''
security invoker
as $$
begin
  if auth.uid() is not null then
    if new.role is distinct from old.role then
      raise exception 'Profile role changes are not permitted from client operations';
    end if;

    if new.student_id is distinct from old.student_id then
      raise exception 'Student ID changes are not permitted from client operations';
    end if;

    if new.created_by is distinct from old.created_by then
      raise exception 'Profile provenance cannot be changed';
    end if;

    if new.full_name is distinct from old.full_name
      or new.roll_number is distinct from old.roll_number
      or new.email is distinct from old.email
      or new.account_status is distinct from old.account_status
      or new.must_change_password is distinct from old.must_change_password
    then
      raise exception 'Profile identity and account fields cannot be changed by normal client operations';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protect_identity_before_update on public.profiles;
create trigger profiles_protect_identity_before_update
before update on public.profiles
for each row execute function public.protect_profile_identity();
