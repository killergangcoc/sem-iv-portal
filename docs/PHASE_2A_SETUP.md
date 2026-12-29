# Phase 2A Setup and Verification

## Implemented SQL versus future backend

The migration files implement RLS, profile mutation protection, active-account row checks, private bucket configuration, and activity-log mutation denial. They do not implement authentication, account provisioning, password changes, session revocation, preview/download signed URLs, or trusted activity-log writes. Those capabilities require separately approved backend implementation in later phases.

## Supabase dashboard setup

1. Use the existing Supabase project `sem-iv-portal` with reference `olbxgizywvykyevjadsr` in region `ap-south-1`; do not create a replacement project.
2. The local project is linked to this hosted project. Linking does not deploy migrations or seed data.
3. Do not create any real users or administrator accounts for this phase.
4. Do not execute migrations or seed data until deployment is separately approved and the remote schema has been checked.
5. After approval, apply migrations in this order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_constraints_and_indexes.sql`
   - `supabase/migrations/003_rls_policies.sql`
   - `supabase/migrations/004_storage_design.sql`
   - `supabase/migrations/005_security_correction.sql`
   - `supabase/migrations/006_announcement_published_at_constraint.sql`
   - `supabase/migrations/007_timestamp_timestamptz_defaults.sql`
6. Run `supabase/seed.sql` only after the migrations are applied and deployment is approved.
7. Open Storage and confirm `sem4-resources` is listed as private.
8. Do not configure the frontend public keys until a later approved phase.

## Deployment status and strategy

At the latest read-only inspection on 2026-12-23, the linked production project had no recorded remote migrations: local migrations `001` through `007` were all pending and have **not** been deployed. The eight application tables, their policies, and migration-defined helper functions and triggers were absent. The `sem4-resources` bucket was absent. The Supabase platform relations `auth.users`, `storage.objects`, and `storage.buckets` exist; RLS is enabled on both Storage relations. Recheck remote history and schema immediately before any approved deployment because this snapshot can change.

Migration history alone does not establish that the database is empty. Do not rewrite historical migrations. Migration `006` checks for published announcements without `published_at` and aborts with a count if any exist; it does not repair or delete records. The announcement table was absent at the latest inspection, so no remote announcement count was available. Migration `007` changes timestamp defaults and the existing update-trigger function; it does not rewrite existing timestamps.

The seed inserts six subjects (`SUB1` through `SUB6`). Its partial-index conflict target uses `WHERE subject_code IS NOT NULL`; reruns skip matching subject codes and do not overwrite existing subject metadata. The seed has not been run against the hosted project and is not included in the migration deployment command below.

## Deployment command (requires separate explicit approval)

Do not run this command until deployment is explicitly approved and the remote state has been rechecked:

```powershell
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' db push --remote=olbxgizywvykyevjadsr --skip-vault --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'
```

- `--remote=olbxgizywvykyevjadsr` selects the production project explicitly.
- `--skip-vault` skips Vault secret synchronization.
- No `--include-seed` means seed data is not included.
- No `--include-roles` means custom role configuration is not included.
- The command applies pending migrations, which create or alter database objects. Migration `004` also inserts or updates the `sem4-resources` bucket configuration.
- This command does not create users, deploy Edge Functions, or change hosted Auth settings.

## Post-deployment verification

Run these read-only checks after an approved deployment. Every row in the first query should report `exists = true` and `rls_enabled = true`.

```sql
with expected(table_name) as (
  values ('profiles'), ('subjects'), ('folders'), ('resources'),
         ('resource_versions'), ('device_sessions'), ('activity_logs'),
         ('announcements')
)
select e.table_name,
       c.oid is not null as exists,
       coalesce(c.relrowsecurity, false) as rls_enabled
from expected e
left join pg_class c
  on c.relname = e.table_name
 and c.relnamespace = 'public'::regnamespace
 and c.relkind in ('r', 'p')
order by e.table_name;
```

Check that all expected policies are present and review their commands and predicates. This also checks that the generic Storage read policy remains absent.

```sql
with expected(schemaname, tablename, policyname) as (
  values
    ('public', 'profiles', 'profiles_select_own_or_admin'),
    ('public', 'subjects', 'subjects_select_visible'),
    ('public', 'subjects', 'subjects_admin_insert'),
    ('public', 'subjects', 'subjects_admin_update'),
    ('public', 'subjects', 'subjects_admin_delete'),
    ('public', 'folders', 'folders_select_visible'),
    ('public', 'folders', 'folders_admin_insert'),
    ('public', 'folders', 'folders_admin_update'),
    ('public', 'folders', 'folders_admin_delete'),
    ('public', 'resources', 'resources_select_authorized'),
    ('public', 'resources', 'resources_admin_insert'),
    ('public', 'resources', 'resources_admin_update'),
    ('public', 'resources', 'resources_admin_delete'),
    ('public', 'resource_versions', 'resource_versions_admin_select'),
    ('public', 'resource_versions', 'resource_versions_admin_insert'),
    ('public', 'resource_versions', 'resource_versions_admin_delete'),
    ('public', 'device_sessions', 'device_sessions_select_own_or_admin'),
    ('public', 'device_sessions', 'device_sessions_admin_update'),
    ('public', 'activity_logs', 'activity_logs_select_own_or_admin'),
    ('public', 'announcements', 'announcements_select_published_or_admin'),
    ('public', 'announcements', 'announcements_admin_insert'),
    ('public', 'announcements', 'announcements_admin_update'),
    ('public', 'announcements', 'announcements_admin_delete'),
    ('storage', 'objects', 'sem4_resources_admin_insert'),
    ('storage', 'objects', 'sem4_resources_admin_update'),
    ('storage', 'objects', 'sem4_resources_admin_delete')
)
select e.schemaname, e.tablename, e.policyname,
       p.cmd, p.roles, p.qual, p.with_check,
       p.policyname is not null as present
from expected e
left join pg_policies p
  on p.schemaname = e.schemaname
 and p.tablename = e.tablename
 and p.policyname = e.policyname
order by e.schemaname, e.tablename, e.policyname;

select not exists (
  select 1 from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname = 'sem4_resources_authorized_read'
) as generic_storage_read_policy_absent;
```

Verify all expected helper functions and triggers. Every row should report `present = true`.

```sql
with expected_functions(name) as (
  values ('set_updated_at'), ('is_admin'), ('is_active_user'),
         ('validate_folder_relationship'), ('validate_resource_relationship'),
         ('protect_profile_identity')
)
select e.name,
       p.oid is not null as present,
       pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer
from expected_functions e
left join pg_proc p
  on p.proname = e.name
 and p.pronamespace = 'public'::regnamespace
order by e.name;

with expected_triggers(table_name, trigger_name) as (
  values
    ('profiles', 'profiles_set_updated_at'),
    ('subjects', 'subjects_set_updated_at'),
    ('folders', 'folders_set_updated_at'),
    ('resources', 'resources_set_updated_at'),
    ('announcements', 'announcements_set_updated_at'),
    ('folders', 'folders_validate_relationship_before_insert'),
    ('folders', 'folders_validate_relationship_before_update'),
    ('resources', 'resources_validate_relationship_before_insert'),
    ('resources', 'resources_validate_relationship_before_update'),
    ('profiles', 'profiles_protect_identity_before_update')
)
select e.table_name, e.trigger_name,
       t.oid is not null as present,
       pg_get_triggerdef(t.oid, true) as definition
from expected_triggers e
left join pg_class c
  on c.relname = e.table_name
 and c.relnamespace = 'public'::regnamespace
left join pg_trigger t
  on t.tgrelid = c.oid
 and t.tgname = e.trigger_name
 and not t.tgisinternal
order by e.table_name, e.trigger_name;
```

Verify the target bucket is private, has a 50 MiB limit, and has exactly the configured MIME allowlist:

```sql
with expected(mime_types) as (
  values (array[
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/jpeg', 'image/png', 'text/plain', 'application/zip',
    'application/x-zip-compressed'
  ]::text[])
)
select b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types,
       b.public = false as is_private,
       b.file_size_limit = 52428800 as size_limit_matches,
       b.allowed_mime_types @> e.mime_types
         and b.allowed_mime_types <@ e.mime_types as mime_set_matches
from storage.buckets b
cross join expected e
where b.id = 'sem4-resources';
```

Verify that all seven migration versions are recorded as applied:

```sql
with expected(version) as (
  values ('001'), ('002'), ('003'), ('004'), ('005'), ('006'), ('007')
)
select e.version,
       exists (
         select 1 from supabase_migrations.schema_migrations m
         where m.version = e.version
       ) as applied
from expected e
order by e.version;
```

The CLI migration history can also be inspected read-only:

```powershell
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' migration list --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'
```

Subject rows can be checked only after seed data is separately approved and applied:

```sql
select id, name, subject_code, display_order
from public.subjects
where deleted_at is null
order by display_order;
```

## Failure and recovery

- Stop on any deployment error. Preserve the error output and identify the migration that failed.
- Inspect remote migration history and schema state read-only before retrying; do not assume a failed command left no partial objects.
- Do not blindly run `migration repair` or mark a migration as applied. Repair changes migration history and does not execute or verify migration SQL; require explicit approval and verify the actual remote state first.
- Never run `db reset` on production.
- Seed data, user or administrator creation, Edge Function deployment, hosted Auth changes, manual SQL reconciliation, and migration repair each require separate explicit approval.

## CLI setup

Supabase CLI is installed at `C:\AI_Workspace\Tools\Supabase\supabase.exe`, and this local project is linked to `sem-iv-portal` (`olbxgizywvykyevjadsr`, `ap-south-1`). Do not run `login` or `link` again unless the local link is intentionally changed. No deployment command has been run. Never commit a service-role key or database password.

## Test plan

The hosted project is linked. Read-only catalog queries have been used for remote inspection; no migrations, seed data, or schema-changing SQL have been executed. SQL behavior tests remain pending and should be run only in a disposable local PostgreSQL/Supabase environment or an approved test project.

### Constraint tests

- Insert a duplicate `profiles.student_id` and expect a unique-constraint violation.
- Insert a duplicate `subjects.subject_code` and expect a unique-constraint violation.
- Insert a folder whose parent belongs to another subject and expect the trigger to reject it.
- Update a folder to point to a descendant folder and expect a circular-reference rejection.
- Insert a resource whose folder belongs to a different subject and expect rejection.
- Insert invalid role or account status values and expect CHECK constraints to reject them.

### RLS tests

Use separate Supabase test identities. Do not use a real administrator password or seed real users.

- Student reads their own profile; student cannot read another profile.
- Student cannot insert, update, or delete subjects, folders, resources, or announcements.
- Student cannot assign `role = 'admin'`.
- Inactive student cannot read visible subjects or resources.
- Student cannot read unpublished announcements.
- Student cannot insert or modify activity logs.
- Admin can manage portal tables only while their profile is active.
- A user without an admin profile cannot pass `is_admin()`.
- Preview-only resource metadata is accessible.
- Download-disabled resources reject download operations in the future backend test.
- Preview-disabled resources reject preview operations even if download is enabled.
- Students have no direct private Storage object read access until the future trusted signed-URL workflow exists.

### Storage tests

- Anonymous request to a private object is rejected.
- Student request for preview-disallowed/download-disabled resource is rejected.
- Admin object write succeeds.
- Student object write fails.
- Signed URL generation occurs only through a future authorized backend operation and expires quickly.

## Validation distinctions

- **SQL syntax inspection:** static review only. CLI config validation and migration dry runs do not execute or fully parse migration SQL.
- **Local database testing:** not run; no local database was started for this audit.
- **Live Supabase testing:** not run. The project is linked, but migrations and seed data have not been deployed.
