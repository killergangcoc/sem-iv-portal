-- SEM IV PORTAL Phase 2A: initial database schema
-- No seed users or privileged credentials are created here.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  student_id text,
  full_name text not null,
  roll_number text,
  email text,
  role text not null default 'student'
    constraint profiles_role_check check (role in ('admin', 'student')),
  account_status text not null default 'active'
    constraint profiles_account_status_check check (account_status in ('active', 'inactive')),
  must_change_password boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  created_by uuid references public.profiles(id) on delete set null,
  constraint profiles_student_fields_check check (
    (role = 'student' and student_id is not null)
    or (role = 'admin' and student_id is null)
  )
);

create unique index if not exists profiles_student_id_key
  on public.profiles (student_id)
  where student_id is not null;

create index if not exists profiles_role_status_idx
  on public.profiles (role, account_status);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  subject_code text,
  display_order integer not null default 0,
  is_visible boolean not null default true,
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  created_by uuid references public.profiles(id) on delete set null,
  constraint subjects_name_not_blank check (btrim(name) <> ''),
  constraint subjects_display_order_nonnegative check (display_order >= 0)
);

create unique index if not exists subjects_subject_code_key
  on public.subjects (subject_code)
  where subject_code is not null;

create index if not exists subjects_visible_order_idx
  on public.subjects (is_visible, display_order)
  where deleted_at is null;

create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  parent_folder_id uuid references public.folders(id) on delete cascade,
  folder_name text not null,
  description text,
  display_order integer not null default 0,
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  created_by uuid references public.profiles(id) on delete set null,
  constraint folders_name_not_blank check (btrim(folder_name) <> ''),
  constraint folders_display_order_nonnegative check (display_order >= 0),
  constraint folders_not_self_parent check (id <> parent_folder_id)
);

create index if not exists folders_subject_parent_idx
  on public.folders (subject_id, parent_folder_id);

create index if not exists folders_deleted_idx
  on public.folders (deleted_at)
  where deleted_at is null;

create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  folder_id uuid references public.folders(id) on delete restrict,
  title text not null,
  description text,
  original_filename text not null,
  storage_path text not null,
  file_extension text not null,
  mime_type text not null,
  file_size bigint not null,
  allow_preview boolean not null default true,
  allow_download boolean not null default true,
  uploaded_by uuid references public.profiles(id) on delete set null,
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint resources_title_not_blank check (btrim(title) <> ''),
  constraint resources_filename_not_blank check (btrim(original_filename) <> ''),
  constraint resources_storage_path_not_blank check (btrim(storage_path) <> ''),
  constraint resources_file_size_nonnegative check (file_size >= 0)
);

create unique index if not exists resources_storage_path_key
  on public.resources (storage_path);

create index if not exists resources_subject_folder_idx
  on public.resources (subject_id, folder_id)
  where deleted_at is null;

create table if not exists public.resource_versions (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  original_filename text not null,
  storage_path text not null,
  file_extension text not null,
  mime_type text not null,
  file_size bigint not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint resource_versions_path_key unique (storage_path),
  constraint resource_versions_size_nonnegative check (file_size >= 0)
);

create table if not exists public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_reference text not null,
  device_type text,
  operating_system text,
  browser text,
  browser_version text,
  ip_address inet,
  created_at timestamptz not null default timezone('utc', now()),
  last_seen_at timestamptz not null default timezone('utc', now()),
  logged_out_at timestamptz,
  is_active boolean not null default true,
  constraint device_sessions_reference_not_blank check (btrim(session_reference) <> '')
);

create unique index if not exists device_sessions_reference_key
  on public.device_sessions (session_reference);

create index if not exists device_sessions_user_active_idx
  on public.device_sessions (user_id, is_active, last_seen_at desc);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  activity_type text not null,
  subject_id uuid references public.subjects(id) on delete set null,
  folder_id uuid references public.folders(id) on delete set null,
  resource_id uuid references public.resources(id) on delete set null,
  device_session_id uuid references public.device_sessions(id) on delete set null,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  constraint activity_logs_type_not_blank check (btrim(activity_type) <> ''),
  constraint activity_logs_metadata_object check (jsonb_typeof(metadata) = 'object')
);

create index if not exists activity_logs_user_created_idx
  on public.activity_logs (user_id, created_at desc);

create index if not exists activity_logs_type_created_idx
  on public.activity_logs (activity_type, created_at desc);

create index if not exists activity_logs_resource_idx
  on public.activity_logs (resource_id);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint announcements_title_not_blank check (btrim(title) <> ''),
  constraint announcements_content_not_blank check (btrim(content) <> '')
);

create index if not exists announcements_published_idx
  on public.announcements (is_published, published_at desc);
