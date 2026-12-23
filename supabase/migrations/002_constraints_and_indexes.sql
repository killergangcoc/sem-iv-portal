-- SEM IV PORTAL Phase 2A: helper functions, integrity triggers, and indexes

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
security invoker
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists subjects_set_updated_at on public.subjects;
create trigger subjects_set_updated_at
before update on public.subjects
for each row execute function public.set_updated_at();

drop trigger if exists folders_set_updated_at on public.folders;
create trigger folders_set_updated_at
before update on public.folders
for each row execute function public.set_updated_at();

drop trigger if exists resources_set_updated_at on public.resources;
create trigger resources_set_updated_at
before update on public.resources
for each row execute function public.set_updated_at();

drop trigger if exists announcements_set_updated_at on public.announcements;
create trigger announcements_set_updated_at
before update on public.announcements
for each row execute function public.set_updated_at();

create or replace function public.is_admin()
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
      and p.role = 'admin'
      and p.account_status = 'active'
  );
$$;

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

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.is_active_user() from public, anon;
grant execute on function public.is_active_user() to authenticated;

create or replace function public.validate_folder_relationship()
returns trigger
language plpgsql
set search_path = ''
security invoker
as $$
declare
  parent_subject_id uuid;
begin
  if new.parent_folder_id is null then
    return new;
  end if;

  if new.parent_folder_id = new.id then
    raise exception 'A folder cannot be its own parent';
  end if;

  select f.subject_id
    into parent_subject_id
  from public.folders f
  where f.id = new.parent_folder_id;

  if not found then
    raise exception 'Parent folder does not exist';
  end if;

  if parent_subject_id <> new.subject_id then
    raise exception 'Parent folder belongs to a different subject';
  end if;

  if exists (
    with recursive folder_chain(id, parent_folder_id) as (
      select f.id, f.parent_folder_id
      from public.folders f
      where f.id = new.parent_folder_id

      union all

      select f.id, f.parent_folder_id
      from public.folders f
      join folder_chain fc on f.id = fc.parent_folder_id
    )
    select 1
    from folder_chain
    where id = new.id
  ) then
    raise exception 'Circular folder relationship is not allowed';
  end if;

  return new;
end;
$$;

drop trigger if exists folders_validate_relationship_before_insert on public.folders;
create trigger folders_validate_relationship_before_insert
before insert on public.folders
for each row execute function public.validate_folder_relationship();

drop trigger if exists folders_validate_relationship_before_update on public.folders;
create trigger folders_validate_relationship_before_update
before update of subject_id, parent_folder_id on public.folders
for each row execute function public.validate_folder_relationship();

create or replace function public.validate_resource_relationship()
returns trigger
language plpgsql
set search_path = ''
security invoker
as $$
declare
  folder_subject_id uuid;
begin
  if new.folder_id is null then
    return new;
  end if;

  select f.subject_id
    into folder_subject_id
  from public.folders f
  where f.id = new.folder_id;

  if not found then
    raise exception 'Folder does not exist';
  end if;

  if folder_subject_id <> new.subject_id then
    raise exception 'Resource folder belongs to a different subject';
  end if;

  return new;
end;
$$;

drop trigger if exists resources_validate_relationship_before_insert on public.resources;
create trigger resources_validate_relationship_before_insert
before insert on public.resources
for each row execute function public.validate_resource_relationship();

drop trigger if exists resources_validate_relationship_before_update on public.resources;
create trigger resources_validate_relationship_before_update
before update of subject_id, folder_id on public.resources
for each row execute function public.validate_resource_relationship();

create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
set search_path = ''
security invoker
as $$
begin
  if auth.uid() is not null then
    if new.role is distinct from old.role then
      raise exception 'Profile role changes are not permitted from client operations';
    end if;

    if new.student_id is distinct from old.student_id then
      raise exception 'Student ID changes are not permitted from client operations';
    end if;

    if new.created_by is distinct from old.created_by then
      raise exception 'Profile provenance cannot be changed';
    end if;

    if new.full_name is distinct from old.full_name
      or new.roll_number is distinct from old.roll_number
      or new.email is distinct from old.email
      or new.account_status is distinct from old.account_status
      or new.must_change_password is distinct from old.must_change_password
    then
      raise exception 'Profile identity and account fields cannot be changed by normal client operations';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protect_identity_before_update on public.profiles;
create trigger profiles_protect_identity_before_update
before update on public.profiles
for each row execute function public.protect_profile_identity();

create index if not exists activity_logs_subject_created_idx
  on public.activity_logs (subject_id, created_at desc);

create index if not exists activity_logs_folder_created_idx
  on public.activity_logs (folder_id, created_at desc);

create index if not exists activity_logs_metadata_idx
  on public.activity_logs using gin (metadata);

create index if not exists announcements_published_at_idx
  on public.announcements (published_at desc)
  where is_published = true;
