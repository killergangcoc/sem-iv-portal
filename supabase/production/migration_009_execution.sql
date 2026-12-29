-- SEM IV PORTAL: Student subject enrollment (Phase 2A extension)
-- This migration adds student-subject enrollment tracking and updates RLS policies.
-- It depends on migration 008 being applied first (is_portal_user(), sem4_private schema).

-- Create student_subjects table to track which students are enrolled in which subjects
create table if not exists public.student_subjects (
  id uuid primary key default gen_random_uuid(),
  student_profile_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  enrolled_at timestamptz not null default timezone('utc', now()),
  unique(student_profile_id, subject_id)
);

-- Index for student enrollment lookups
create index if not exists student_subjects_student_id_idx
  on public.student_subjects (student_profile_id);
create index if not exists student_subjects_subject_id_idx
  on public.student_subjects (subject_id);

-- RLS: Enable row level security on the enrollment table
alter table public.student_subjects enable row level security;

-- Provide SELECT privilege to authenticated role
grant SELECT on table public.student_subjects to authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.student_subjects TO service_role;

-- Students may read only their own enrollment rows
drop policy if exists "student_subjects_student_select" on public.student_subjects;
create policy "student_subjects_student_select" on public.student_subjects
  for select
  using (student_profile_id = auth.uid());

-- Updated RLS policy for resources that includes enrollment check
-- Students may only select resources in subjects they are enrolled in (or if admin)
drop policy if exists "resources_select_authorized" on public.resources;
create policy "resources_select_authorized" on public.resources
for select
using (
  public.is_admin()
  or (
    public.is_portal_user()
    and deleted_at is null
    and (allow_preview = true or allow_download = true)
    and exists (
      select 1 from public.subjects s
      where s.id = resources.subject_id
        and s.is_visible = true
        and s.deleted_at is null
    )
    and exists (
      select 1 from public.student_subjects ss
      where ss.student_profile_id = auth.uid()
      and ss.subject_id = resources.subject_id
    )
  )
);

-- Comment
comment on table public.student_subjects is 'Links student profiles to enrolled subjects. Used for resource access authorization.';
comment on column public.student_subjects.student_profile_id is 'References public.profiles.id (which references auth.users.id)';
comment on column public.student_subjects.subject_id is 'References public.subjects(id)';