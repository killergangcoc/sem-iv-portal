-- Keep timestamptz defaults independent of the session timezone.
alter table public.profiles
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.subjects
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.folders
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.resources
  alter column created_at set default now(),
  alter column updated_at set default now();

alter table public.resource_versions
  alter column created_at set default now();

alter table public.device_sessions
  alter column created_at set default now(),
  alter column last_seen_at set default now();

alter table public.activity_logs
  alter column created_at set default now();

alter table public.announcements
  alter column created_at set default now(),
  alter column updated_at set default now();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
security invoker
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;