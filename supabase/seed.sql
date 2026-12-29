-- SEM IV PORTAL: initial subject labels only.
-- No users, passwords, administrator profiles, or auth identities are created.

insert into public.subjects (
  name,
  description,
  subject_code,
  display_order,
  is_visible,
  created_by
)
values
  ('Subject 1', null, 'SUB1', 1, true, null),
  ('Subject 2', null, 'SUB2', 2, true, null),
  ('Subject 3', null, 'SUB3', 3, true, null),
  ('Subject 4', null, 'SUB4', 4, true, null),
  ('Subject 5', null, 'SUB5', 5, true, null),
  ('Subject 6', null, 'SUB6', 6, true, null)
on conflict (subject_code) where subject_code is not null do nothing;
