-- Spec 002, T003: who may change members and houses, and a house always has
-- an admin (data-model.md "Who may change what"; research R3, R4, R6). Each
-- row of that table has a test here. The simultaneous case is in
-- tests/integration/admin-race.test.ts (it needs two connections).
begin;
select plan(40);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000003a', 'mr-admin-a@example.com'),
  ('b0000000-0000-4000-8000-00000000003b', 'mr-adult-a@example.com'),
  ('e0000000-0000-4000-8000-00000000003e', 'mr-adult2-a@example.com'),
  ('d0000000-0000-4000-8000-00000000003d', 'mr-admin-b@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000031', 'MR House A'),
  ('22222222-0000-4000-8000-000000000032', 'MR House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031',
   'a0000000-0000-4000-8000-00000000003a', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000032', '11111111-0000-4000-8000-000000000031',
   'b0000000-0000-4000-8000-00000000003b', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-000000000033', '11111111-0000-4000-8000-000000000031',
   null, 'Kid A', 3, 'kid'),
  ('aaaaaaaa-0000-4000-8000-000000000034', '11111111-0000-4000-8000-000000000031',
   'e0000000-0000-4000-8000-00000000003e', 'Adult A2', 5, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000031', '22222222-0000-4000-8000-000000000032',
   'd0000000-0000-4000-8000-00000000003d', 'Admin B', 4, 'admin');

set local role authenticated;

-- ---- Yourself (as Adult A) --------------------------------------------------------

select set_config('request.jwt.claims', '{"sub": "b0000000-0000-4000-8000-00000000003b", "role": "authenticated"}', true);

select lives_ok($$ update identity.members set display_name = 'Adult A!', photo_path = 'p/a.webp', color = 7
                   where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'you change your own name, photo and colour');
select lives_ok($$ update identity.members set language = 'en', theme = 'dark'
                   where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'you change your own language and look');
select throws_like($$ update identity.members set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'HOMI_NOT_ALLOWED%', '002 AC-6.1 an adult can''t make themselves admin');

-- ---- An adult on others -------------------------------------------------------------

select throws_like($$ update identity.members set display_name = 'Renamed' where id = 'aaaaaaaa-0000-4000-8000-000000000033' $$,
  'HOMI_NOT_ALLOWED%', '002 AC-4.5 an adult can''t edit a kid''s profile');
select throws_like($$ update identity.members set color = 9 where id = 'aaaaaaaa-0000-4000-8000-000000000031' $$,
  'HOMI_NOT_ALLOWED%', '002 AC-4.5 an adult can''t edit another adult''s or an admin''s profile');
select throws_like($$ update identity.members set language = 'en' where id = 'aaaaaaaa-0000-4000-8000-000000000034' $$,
  'HOMI_NOT_ALLOWED%', 'an adult can''t change another adult''s language');
select throws_like($$ update identity.members set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000034' $$,
  'HOMI_NOT_ALLOWED%', '002 AC-6.1 an adult can''t change a role');
select throws_like($$ update identity.members set removed_at = now(), removed_reason = 'removed'
                      where id = 'aaaaaaaa-0000-4000-8000-000000000034' $$,
  'HOMI_NOT_ALLOWED%', '002 AC-6.1 an adult can''t remove a member');
select throws_like($$ insert into identity.members (house_id, display_name, color, role)
                      values ('11111111-0000-4000-8000-000000000031', 'New kid', 6, 'kid') $$,
  'HOMI_NOT_ALLOWED%', '002 AC-6.1 an adult can''t add a kid');
select throws_like($$ update identity.members set birth_date = '2019-01-01' where id = 'aaaaaaaa-0000-4000-8000-000000000033' $$,
  'HOMI_NOT_ALLOWED%', 'an adult can''t change a kid''s birth date');

-- An adult changes the house's look, but can't delete it.
select lives_ok($$ update identity.houses set name = 'MR House A renamed', emoji = '🌳', accent_palette = 'rose'
                   where id = '11111111-0000-4000-8000-000000000031' $$,
  'an adult changes the house''s name, emoji and palette');
select throws_like($$ update identity.houses set deleted_at = now() where id = '11111111-0000-4000-8000-000000000031' $$,
  'HOMI_NOT_ALLOWED%', 'an adult can''t delete the house');
select throws_ok($$ update identity.houses set time_zone = 'UTC' where id = '11111111-0000-4000-8000-000000000031' $$,
  '42501', null, 'nobody changes the house''s time zone');

-- ---- An admin on others (as Admin A) -------------------------------------------------

select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-00000000003a", "role": "authenticated"}', true);

select lives_ok($$ insert into identity.members (house_id, display_name, color, role, birth_date)
                   values ('11111111-0000-4000-8000-000000000031', 'Kid A2', 8, 'kid', '2020-02-02') $$,
  'an admin adds a kid with a birth date');
select throws_ok($$ insert into identity.members (id, house_id, display_name, color, role)
                    values (gen_random_uuid(), '11111111-0000-4000-8000-000000000031', 'Kid A3', 8, 'kid') $$,
  '42501', null, 'the app doesn''t choose a new member''s id');
select throws_like($$ insert into identity.members (house_id, display_name, color, role)
                      values ('11111111-0000-4000-8000-000000000031', 'Adult', 6, 'adult') $$,
  'HOMI_NOT_ALLOWED%', 'an admin can''t add an adult directly');
select throws_ok($$ insert into identity.members (house_id, display_name, color, role)
                    values ('22222222-0000-4000-8000-000000000032', 'Kid', 6, 'kid') $$,
  '42501', null, 'an admin can''t add a kid to another house');
select lives_ok($$ update identity.members set display_name = 'Kid A!', color = 10, photo_path = 'p/k.webp',
                   birth_date = '2017-03-03' where id = 'aaaaaaaa-0000-4000-8000-000000000033' $$,
  'an admin changes a kid''s name, photo, colour and birth date');
select throws_like($$ update identity.members set role = 'adult' where id = 'aaaaaaaa-0000-4000-8000-000000000033' $$,
  'HOMI_NOT_ALLOWED%', 'a kid stays a kid');
select throws_like($$ update identity.members set display_name = 'Renamed' where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'HOMI_NOT_ALLOWED%', 'an admin can''t change an adult''s profile');
select throws_like($$ update identity.members set role = 'kid' where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'HOMI_NOT_ALLOWED%', 'an admin can''t make an adult a kid');
select lives_ok($$ update identity.members set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'an admin makes an adult admin');
select lives_ok($$ update identity.members set role = 'adult' where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'an admin makes an admin adult again');
select throws_like($$ update identity.members set removed_at = now(), removed_reason = 'left'
                      where id = 'aaaaaaaa-0000-4000-8000-000000000034' $$,
  'HOMI_NOT_ALLOWED%', 'an admin removes; only a member leaves');
select lives_ok($$ update identity.members set removed_at = now(), removed_reason = 'removed'
                   where display_name = 'Kid A2' $$,
  'an admin removes a kid');
select results_eq($$ select removed_reason, removed_by from identity.members where display_name = 'Kid A2' $$,
  $$ values ('removed', 'aaaaaaaa-0000-4000-8000-000000000031'::uuid) $$,
  'removing records the reason and who removed them');
select throws_like($$ update identity.members set display_name = 'Back' where display_name = 'Kid A2' $$,
  'HOMI_NOT_ALLOWED%', 'a removed member isn''t changed');
select throws_ok($$ update identity.members set user_id = 'd0000000-0000-4000-8000-00000000003d'
                    where id = 'aaaaaaaa-0000-4000-8000-000000000033' $$,
  '42501', null, 'nobody changes a member''s login');
select throws_ok($$ update identity.members set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000033' $$,
  '42501', null, 'members are removed, never soft-deleted by the app');
select is_empty($$ update identity.members set display_name = 'X' where id = 'bbbbbbbb-0000-4000-8000-000000000031'
                   returning id $$,
  'an admin can''t change a member of another house (it isn''t even visible)');

-- ---- The last admin ------------------------------------------------------------------

select throws_like($$ update identity.members set removed_at = now(), removed_reason = 'left'
                      where id = 'aaaaaaaa-0000-4000-8000-000000000031' $$,
  'HOMI_LAST_ADMIN%', '002 AC-3.6 the only admin can''t leave');

-- Two admins: one may step down, the second may not.
select lives_ok($$ update identity.members set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'Admin A makes Adult A admin');
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-4000-8000-00000000003b", "role": "authenticated"}', true);
select lives_ok($$ update identity.members set role = 'adult' where id = 'aaaaaaaa-0000-4000-8000-000000000031' $$,
  'with two admins, one can be made adult');
select throws_like($$ update identity.members set removed_at = now(), removed_reason = 'removed'
                      where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'HOMI_NOT_ALLOWED%', 'an admin can''t remove themselves (they leave)');
select throws_like($$ update identity.members set removed_at = now(), removed_reason = 'left'
                      where id = 'aaaaaaaa-0000-4000-8000-000000000032' $$,
  'HOMI_LAST_ADMIN%', '002 AC-3.6 the last admin can''t be demoted or removed');

-- ---- Leaving ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub": "e0000000-0000-4000-8000-00000000003e", "role": "authenticated"}', true);
select lives_ok($$ update identity.members set removed_at = now(), removed_reason = 'left'
                   where id = 'aaaaaaaa-0000-4000-8000-000000000034' $$,
  'an adult leaves the house');
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-00000000003a", "role": "authenticated"}', true);
select results_eq($$ select removed_reason, removed_by from identity.members where id = 'aaaaaaaa-0000-4000-8000-000000000034' $$,
  $$ values ('left', 'aaaaaaaa-0000-4000-8000-000000000034'::uuid) $$,
  'leaving records the reason, and that they left themselves');

select set_config('request.jwt.claims', '{"sub": "d0000000-0000-4000-8000-00000000003d", "role": "authenticated"}', true);
select throws_like($$ update identity.members set removed_at = now(), removed_reason = 'left'
                      where id = 'bbbbbbbb-0000-4000-8000-000000000031' $$,
  'HOMI_ONLY_LOGIN%', 'the only member with a login can''t leave');

-- ---- Deleting a house ----------------------------------------------------------------

select lives_ok($$ update identity.houses set deleted_at = now() where id = '22222222-0000-4000-8000-000000000032' $$,
  'an admin deletes the house');
select is_empty($$ update identity.houses set deleted_at = null where id = '22222222-0000-4000-8000-000000000032'
                   returning id $$,
  'a deleted house can''t be restored by an update: its former admin no longer sees it');
reset role;

select * from finish();
rollback;
