-- Read-only verification script for Migration 009
-- This script checks the state of the database after migration 009 execution.
-- Run via Supabase Dashboard SQL Editor (read-only mode).

-- 1. Verify public.student_subjects table exists
SELECT
  table_schema,
  table_name,
  table_type
FROM information_schema.tables
WHERE table_name = 'student_subjects'
AND table_schema = 'public';

-- 2. Verify RLS is enabled on student_subjects
SELECT
  relname,
  relrowsecurity,
  relforcerowsecurity
FROM pg_class
WHERE relname = 'student_subjects';

-- 3. Verify the student SELECT policy exists
SELECT
  polname,
  polcmd,
  polroles,
  polqual
FROM pg_policy
WHERE polname = 'student_subjects_student_select';

-- 4. Verify authenticated has SELECT permission on student_subjects
SELECT
  grantee,
  table_name,
  privilege_type
FROM information_schema.table_privileges
WHERE table_name = 'student_subjects'
AND grantee = 'authenticated'
AND privilege_type = 'SELECT';

-- 5. Verify service_role has SELECT, INSERT, DELETE permissions on student_subjects
SELECT
  grantee,
  table_name,
  privilege_type
FROM information_schema.table_privileges
WHERE table_name = 'student_subjects'
AND grantee = 'service_role'
AND privilege_type IN ('SELECT', 'INSERT', 'DELETE');

-- 6. Verify both indexes exist
SELECT
  indexname,
  indexdef
FROM pg_indexes
WHERE tablename = 'student_subjects'
AND schemaname = 'public'
ORDER BY indexname;

-- 7. Verify expected foreign keys and unique constraint exist
SELECT
  tc.constraint_name,
  tc.constraint_type,
  kcu.column_name,
  kcu.ordinal_position,
  ccu.table_schema AS referenced_table_schema,
  ccu.table_name AS referenced_table_name,
  ccu.column_name AS referenced_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_catalog = kcu.constraint_catalog
  AND tc.constraint_schema = kcu.constraint_schema
  AND tc.constraint_name = kcu.constraint_name
  AND tc.table_name = kcu.table_name
JOIN information_schema.constraint_column_usage AS ccu
  ON tc.constraint_catalog = ccu.constraint_catalog
  AND tc.constraint_schema = ccu.constraint_schema
  AND tc.constraint_name = ccu.constraint_name
WHERE tc.table_name = 'student_subjects'
  AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
  AND tc.table_schema = 'public'
ORDER BY tc.constraint_name, kcu.ordinal_position;

-- 8. Verify the updated resource SELECT policy exists
SELECT
  polname,
  polcmd,
  polqual
FROM pg_policy
WHERE polname = 'resources_select_authorized';
