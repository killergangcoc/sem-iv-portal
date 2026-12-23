-- SEM IV PORTAL Phase 2A: private storage bucket design
-- This migration does not upload files or create application users.

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'sem4-resources',
  'sem4-resources',
  false,
  52428800,
  array[
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/jpeg',
    'image/png',
    'text/plain',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "sem4_resources_admin_insert" on storage.objects;
create policy "sem4_resources_admin_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'sem4-resources'
    and public.is_admin()
  );

drop policy if exists "sem4_resources_admin_update" on storage.objects;
create policy "sem4_resources_admin_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'sem4-resources'
    and public.is_admin()
  )
  with check (
    bucket_id = 'sem4-resources'
    and public.is_admin()
  );

drop policy if exists "sem4_resources_admin_delete" on storage.objects;
create policy "sem4_resources_admin_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'sem4-resources'
    and public.is_admin()
  );

-- Generic student Storage SELECT is intentionally disabled.
-- A future trusted backend will authorize preview/download independently and
-- generate short-lived signed URLs instead of exposing operations to browser RLS.
drop policy if exists "sem4_resources_authorized_read" on storage.objects;
