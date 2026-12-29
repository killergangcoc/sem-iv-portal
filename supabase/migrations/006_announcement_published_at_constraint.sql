-- Require a publication timestamp without modifying existing announcements.
do $$
declare
  invalid_count bigint;
begin
  select count(*)
    into invalid_count
  from public.announcements
  where is_published
    and published_at is null;

  if invalid_count > 0 then
    raise exception
      'Cannot enforce announcements_published_at_required: % published announcement(s) have no published_at. Review existing rows explicitly before retrying.',
      invalid_count;
  end if;
end;
$$;

alter table public.announcements
  add constraint announcements_published_at_required
  check (not is_published or published_at is not null)
  not valid;

alter table public.announcements
  validate constraint announcements_published_at_required;