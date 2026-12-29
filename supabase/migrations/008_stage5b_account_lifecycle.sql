alter table public.profiles
  drop constraint profiles_account_status_check;

alter table public.profiles
  add constraint profiles_account_status_check
  check (account_status in ('pending', 'active', 'inactive'));

alter table public.profiles
  alter column account_status set default 'pending',
  alter column must_change_password set default true;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.account_status = 'active'
  );
$$;

create or replace function public.is_portal_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.account_status = 'active'
      and p.must_change_password = false
  );
$$;

revoke execute on function public.is_portal_user() from public, anon;
grant execute on function public.is_portal_user() to authenticated;

drop policy if exists "subjects_select_visible" on public.subjects;
create policy "subjects_select_visible"
on public.subjects
for select
using (
  public.is_admin()
  or (
    public.is_portal_user()
    and is_visible = true
    and deleted_at is null
  )
);

drop policy if exists "folders_select_visible" on public.folders;
create policy "folders_select_visible"
on public.folders
for select
using (
  public.is_admin()
  or (
    public.is_portal_user()
    and deleted_at is null
    and exists (
      select 1
      from public.subjects s
      where s.id = folders.subject_id
        and s.is_visible = true
        and s.deleted_at is null
    )
  )
);

drop policy if exists "resources_select_authorized" on public.resources;
create policy "resources_select_authorized"
on public.resources
for select
using (
  public.is_admin()
  or (
    public.is_portal_user()
    and deleted_at is null
    and (allow_preview = true or allow_download = true)
    and exists (
      select 1
      from public.subjects s
      where s.id = resources.subject_id
        and s.is_visible = true
        and s.deleted_at is null
    )
  )
);

drop policy if exists "device_sessions_select_own_or_admin" on public.device_sessions;
create policy "device_sessions_select_own_or_admin"
on public.device_sessions
for select
using (
  public.is_admin()
  or (public.is_portal_user() and user_id = auth.uid())
);

drop policy if exists "activity_logs_select_own_or_admin" on public.activity_logs;
create policy "activity_logs_select_own_or_admin"
on public.activity_logs
for select
using (
  public.is_admin()
  or (public.is_portal_user() and user_id = auth.uid())
);

drop policy if exists "announcements_select_published_or_admin" on public.announcements;
create policy "announcements_select_published_or_admin"
on public.announcements
for select
using (
  public.is_admin()
  or (
    public.is_portal_user()
    and is_published = true
    and published_at is not null
  )
);

create schema if not exists sem4_private;
revoke all on schema sem4_private from public, anon, authenticated;
grant usage on schema sem4_private to service_role;

create table if not exists sem4_private.portal_rate_limits (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);

create index if not exists portal_rate_limits_window_idx
  on sem4_private.portal_rate_limits (window_started_at);

alter table sem4_private.portal_rate_limits enable row level security;
revoke all on table sem4_private.portal_rate_limits from public, anon, authenticated, service_role;

create or replace function public.consume_portal_rate_limit(
  p_key_hash text,
  p_window_seconds integer,
  p_max_attempts integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
begin
  if p_key_hash !~ '^[0-9a-f]{64}$'
    or p_window_seconds < 1
    or p_window_seconds > 86400
    or p_max_attempts < 1
    or p_max_attempts > 1000
  then
    raise exception 'Invalid rate-limit parameters';
  end if;

  insert into sem4_private.portal_rate_limits as limits (
    key_hash,
    window_started_at,
    attempts
  )
  values (p_key_hash, now(), 1)
  on conflict (key_hash) do update
  set
    window_started_at = case
      when limits.window_started_at <= now() - pg_catalog.make_interval(secs => p_window_seconds)
        then now()
      else limits.window_started_at
    end,
    attempts = case
      when limits.window_started_at <= now() - pg_catalog.make_interval(secs => p_window_seconds)
        then 1
      else limits.attempts + 1
    end
  returning attempts into current_attempts;

  delete from sem4_private.portal_rate_limits
  where window_started_at < now() - interval '1 day';

  return current_attempts <= p_max_attempts;
end;
$$;

revoke all on function public.consume_portal_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_portal_rate_limit(text, integer, integer)
  to service_role;