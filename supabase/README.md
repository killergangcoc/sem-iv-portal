# SEM IV PORTAL Supabase Foundation

This directory contains the version-controlled database foundation for Phase 2A. It does not enable authentication, create accounts, implement Edge Functions, or upload files.

## Migration order

Apply migrations in filename order:

1. `migrations/001_initial_schema.sql`
2. `migrations/002_constraints_and_indexes.sql`
3. `migrations/003_rls_policies.sql`
4. `migrations/004_storage_design.sql`
5. `migrations/005_security_correction.sql`
6. `seed.sql`

The migrations assume a normal Supabase project with `auth.users`, `auth.uid()`, and `storage` already available.

For a fresh setup, migrations 001-005 establish the corrected final state. If migrations 001-004 were already applied to a live database, do not edit or rewrite their historical contents; apply only migration 005. No live project is currently connected to this workspace.

## Requirements

- Supabase CLI or the Supabase SQL Editor
- A project created by the project owner
- Database owner access for migration application
- No service-role key or database password stored in this repository

## Apply with Supabase CLI

If the owner has created a project and authenticated the CLI, run:

```powershell
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push
supabase db seed
```

Do not add the project URL, anon key, database password, service-role key, or project-ref secret to repository files.

## Apply manually

In the Supabase SQL Editor, execute each migration in order, then execute `seed.sql`. Review the output after each statement batch.

## Validation status

No live Supabase project or PostgreSQL runtime was available during implementation. SQL files received editor-level syntax checks, but were not executed against a live database. A live project owner must perform migration testing before these SQL files are considered runtime-verified.
