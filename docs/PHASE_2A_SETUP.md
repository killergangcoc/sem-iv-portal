# Phase 2A Setup and Verification

## Implemented SQL versus future backend

The migration files implement RLS, profile mutation protection, active-account row checks, private bucket configuration, and activity-log mutation denial. They do not implement authentication, account provisioning, password changes, session revocation, preview/download signed URLs, or trusted activity-log writes. Those capabilities require separately approved backend implementation in later phases.

## Supabase dashboard setup

1. Sign in at Supabase and create a project for Sem IV Portal.
2. Record the project reference only as deployment configuration outside Git.
3. Do not create any real users or administrator accounts for this phase.
4. Open the SQL Editor.
5. Execute migrations in this order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_constraints_and_indexes.sql`
   - `supabase/migrations/003_rls_policies.sql`
   - `supabase/migrations/004_storage_design.sql`
   - `supabase/migrations/005_security_correction.sql`
6. Execute `supabase/seed.sql` to seed only Subject 1 through Subject 6.
7. Open Storage and confirm `sem4-resources` is listed as private.
8. Do not configure the frontend public keys until a later approved phase.

## SQL Editor validation

After migration, run:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'profiles', 'subjects', 'folders', 'resources', 'resource_versions',
    'device_sessions', 'activity_logs', 'announcements'
  );

select id, name, subject_code, display_order
from public.subjects
where deleted_at is null
order by display_order;

select id, name, public, file_size_limit
from storage.buckets
where id = 'sem4-resources';
```

## Migration strategy

For a fresh database, apply migrations 001 through 005 and then seed.

If migrations 001 through 004 have already been applied to a live project, do not modify their historical SQL. Apply migration 005 only as a non-destructive corrective migration. No live Supabase project is currently connected.

## CLI setup

Install Supabase CLI only if it is not already available. Then:

```powershell
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push
supabase db seed
```

`<PROJECT_REF>` is a deployment identifier supplied by the project owner. Never use or commit a service-role key or database password.

## Test plan

No live database is available in this workspace. The following checks must be run in a disposable local PostgreSQL/Supabase environment or in a test Supabase project.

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

- **SQL syntax inspection:** pending until a PostgreSQL parser or live database executes the files.
- **Local database testing:** not run; no `psql`, Supabase CLI, or Docker was available in the workspace.
- **Live Supabase testing:** not run; no project URL or database credentials were provided.
