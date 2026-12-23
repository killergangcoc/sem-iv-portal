-- SEM IV PORTAL Phase 2A: Row Level Security policies

alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.folders enable row level security;
alter table public.resources enable row level security;
alter table public.resource_versions enable row level security;
alter table public.device_sessions enable row level security;
alter table public.activity_logs enable row level security;
alter table public.announcements enable row level security;

-- Profiles: users may read themselves; admins may manage profiles.
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
on public.profiles
for select
using (
  public.is_admin()
  or (public.is_active_user() and id = auth.uid())
);

-- Profile creation and updates are excluded from ordinary authenticated clients.
-- Student provisioning and account/profile administration are future trusted backend operations.
drop policy if exists "profiles_insert_admin" on public.profiles;
drop policy if exists "profiles_insert_provisioner" on public.profiles;
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
drop policy if exists "profiles_update_denied" on public.profiles;

-- Subjects: active users may read visible, non-deleted subjects.
drop policy if exists "subjects_select_visible" on public.subjects;
create policy "subjects_select_visible"
on public.subjects
for select
using (
  public.is_admin()
  or (
    public.is_active_user()
    and is_visible = true
    and deleted_at is null
  )
);

drop policy if exists "subjects_admin_insert" on public.subjects;
create policy "subjects_admin_insert"
on public.subjects
for insert
with check (public.is_admin());

drop policy if exists "subjects_admin_update" on public.subjects;
create policy "subjects_admin_update"
on public.subjects
for update
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "subjects_admin_delete" on public.subjects;
create policy "subjects_admin_delete"
on public.subjects
for delete
using (public.is_admin());

-- Folders: students may read folders beneath visible subjects.
drop policy if exists "folders_select_visible" on public.folders;
create policy "folders_select_visible"
on public.folders
for select
using (
  public.is_admin()
  or (
    public.is_active_user()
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

drop policy if exists "folders_admin_insert" on public.folders;
create policy "folders_admin_insert"
on public.folders
for insert
with check (public.is_admin());

drop policy if exists "folders_admin_update" on public.folders;
create policy "folders_admin_update"
on public.folders
for update
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "folders_admin_delete" on public.folders;
create policy "folders_admin_delete"
on public.folders
for delete
using (public.is_admin());

-- Resources: active students only receive metadata when preview or download is allowed.
drop policy if exists "resources_select_authorized" on public.resources;
create policy "resources_select_authorized"
on public.resources
for select
using (
  public.is_admin()
  or (
    public.is_active_user()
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

drop policy if exists "resources_admin_insert" on public.resources;
create policy "resources_admin_insert"
on public.resources
for insert
with check (public.is_admin());

drop policy if exists "resources_admin_update" on public.resources;
create policy "resources_admin_update"
on public.resources
for update
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "resources_admin_delete" on public.resources;
create policy "resources_admin_delete"
on public.resources
for delete
using (public.is_admin());

-- Resource versions are administrative audit/restore metadata only.
drop policy if exists "resource_versions_admin_select" on public.resource_versions;
create policy "resource_versions_admin_select"
on public.resource_versions
for select
using (public.is_admin());

drop policy if exists "resource_versions_admin_insert" on public.resource_versions;
create policy "resource_versions_admin_insert"
on public.resource_versions
for insert
with check (public.is_admin());

drop policy if exists "resource_versions_admin_delete" on public.resource_versions;
create policy "resource_versions_admin_delete"
on public.resource_versions
for delete
using (public.is_admin());

-- Device sessions: own read, admin read/update/revoke.
drop policy if exists "device_sessions_select_own_or_admin" on public.device_sessions;
create policy "device_sessions_select_own_or_admin"
on public.device_sessions
for select
using (
  public.is_admin()
  or (public.is_active_user() and user_id = auth.uid())
);

drop policy if exists "device_sessions_admin_update" on public.device_sessions;
create policy "device_sessions_admin_update"
on public.device_sessions
for update
using (public.is_admin())
with check (public.is_admin());

-- Activity logs are append-only for ordinary database clients; admins may read.
drop policy if exists "activity_logs_select_own_or_admin" on public.activity_logs;
create policy "activity_logs_select_own_or_admin"
on public.activity_logs
for select
using (
  public.is_admin()
  or (public.is_active_user() and user_id = auth.uid())
);

-- No INSERT, UPDATE, or DELETE policies for ordinary students or admins.
-- Trusted Edge Functions/service-role operations remain responsible for log writes.

-- Announcements: published announcements are visible to active users.
drop policy if exists "announcements_select_published_or_admin" on public.announcements;
create policy "announcements_select_published_or_admin"
on public.announcements
for select
using (
  public.is_admin()
  or (
    public.is_active_user()
    and is_published = true
    and published_at is not null
  )
);

drop policy if exists "announcements_admin_insert" on public.announcements;
create policy "announcements_admin_insert"
on public.announcements
for insert
with check (public.is_admin());

drop policy if exists "announcements_admin_update" on public.announcements;
create policy "announcements_admin_update"
on public.announcements
for update
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "announcements_admin_delete" on public.announcements;
create policy "announcements_admin_delete"
on public.announcements
for delete
using (public.is_admin());
