-- Spec 001, T014: the identity tables (AC-5.1 schema part; data-model.md
-- "identity"). Also exercises the real member lookups from 0001_platform.sql.
-- Updated in spec 002 (T002, T003): the new columns and triggers, and the
-- member rules that replaced spec 001's interim ones (members_rules.test.sql
-- has the full table).
-- Rows are found by this test's own ids, so it passes with or without the
-- seed data (npm run setup:local) in the database.
begin;
select plan(29);

-- Two logins (auth.users rows) and a third with no house.
insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000000a', 'identity-test-admin@example.com'),
  ('b0000000-0000-4000-8000-00000000000b', 'identity-test-adult@example.com'),
  ('c0000000-0000-4000-8000-00000000000c', 'identity-test-other@example.com');

-- Seeded the way the seed script does it: as the service role.
set local role service_role;
insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000001', 'Test House A'),
  ('22222222-0000-4000-8000-000000000002', 'Test House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-00000000000a', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-00000000000b', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001',
   null, 'Kid A', 3, 'kid');
reset role;

-- ---- Columns and defaults ---------------------------------------------------

select columns_are('identity', 'houses',
  array['id', 'name', 'time_zone', 'accent_palette', 'look', 'emoji', 'cover_photo_path',
        'created_at', 'updated_at', 'created_by', 'updated_by', 'deleted_at', 'deleted_by'],
  'houses has exactly the documented columns');
select columns_are('identity', 'members',
  array['id', 'house_id', 'user_id', 'display_name', 'photo_path', 'color', 'role', 'language',
        'theme', 'removed_at', 'birth_date', 'removed_by', 'removed_reason',
        'created_at', 'updated_at', 'created_by', 'updated_by', 'deleted_at', 'deleted_by'],
  'members has exactly the documented columns');
select results_eq(
  $$ select time_zone, accent_palette from identity.houses where id = '11111111-0000-4000-8000-000000000001' $$,
  $$ values ('Asia/Jerusalem', 'teal') $$,
  'a house defaults to Asia/Jerusalem and the teal palette');
select results_eq(
  $$ select language, theme from identity.members where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  $$ values ('he', 'system') $$,
  'a member defaults to Hebrew and following the device');

-- ---- Constraints --------------------------------------------------------------

select throws_ok($$ insert into identity.houses (name) values ('') $$, '23514', null,
  'a house name can''t be empty');
select throws_ok($$ insert into identity.houses (name) values ('   ') $$, '23514', null,
  'a house name can''t be only spaces');
select throws_ok($$ insert into identity.houses (name) values (repeat('א', 61)) $$, '23514', null,
  'a house name is at most 60 characters');
select lives_ok($$ insert into identity.houses (name) values (repeat('א', 60)) $$,
  'a 60-character house name is fine');
select throws_ok($$ insert into identity.houses (name, accent_palette) values ('X', 'purple') $$,
  '23514', null, 'the accent palette is one of the six');

select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role)
     values ('11111111-0000-4000-8000-000000000001', repeat('a', 41), 1, 'adult') $$,
  '23514', null, 'a display name is at most 40 characters');
select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role)
     values ('11111111-0000-4000-8000-000000000001', '', 1, 'adult') $$,
  '23514', null, 'a display name can''t be empty');
select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role)
     values ('11111111-0000-4000-8000-000000000001', 'X', 13, 'adult') $$,
  '23514', null, 'the member colour is 1–12');
select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role)
     values ('11111111-0000-4000-8000-000000000001', 'X', 1, 'owner') $$,
  '23514', null, 'the role is admin, adult or kid');
select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role, language)
     values ('11111111-0000-4000-8000-000000000001', 'X', 1, 'adult', 'fr') $$,
  '23514', null, 'the language is he or en');
select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role, theme)
     values ('11111111-0000-4000-8000-000000000001', 'X', 1, 'adult', 'auto') $$,
  '23514', null, 'the theme is system, light or dark');

select throws_ok(
  $$ insert into identity.members (house_id, user_id, display_name, color, role)
     values ('11111111-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-00000000000c', 'Kid', 4, 'kid') $$,
  '23514', null, 'a kid can''t have a login');

select throws_ok(
  $$ insert into identity.members (house_id, user_id, display_name, color, role)
     values ('22222222-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-00000000000a', 'Admin A again', 5, 'adult') $$,
  '23505', null, 'a second active membership for one login is rejected');

-- …but after leaving (removed) the login may join another house.
update identity.members set removed_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000002';
select lives_ok(
  $$ insert into identity.members (house_id, user_id, display_name, color, role)
     values ('22222222-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-00000000000b', 'Adult in B', 5, 'adult') $$,
  'a removed member''s login can join another house');
-- Put things back for the rest of the test.
update identity.members set deleted_at = now()
where user_id = 'b0000000-0000-4000-8000-00000000000b' and display_name = 'Adult in B';
update identity.members set removed_at = null where id = 'aaaaaaaa-0000-4000-8000-000000000002';

-- ---- Data rules from enable_household_table ---------------------------------------

select triggers_are('identity', 'houses',
  array['stamp_audit_columns', 'block_hard_delete', 'block_truncate', 'write_audit_log',
        'check_house_change', 'remove_members_with_house'],
  'houses has the standard triggers, plus spec 002''s house rules');
select triggers_are('identity', 'members',
  array['stamp_audit_columns', 'block_hard_delete', 'block_truncate', 'write_audit_log',
        'check_member_change', 'stamp_removed', 'keep_an_admin'],
  'members has the standard triggers, plus spec 002''s member rules');

-- ---- As a signed-in member (real lookups, from the login's token) ------------------

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);
set local role authenticated;

select is(platform.current_member_id(), 'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
  'current_member_id is the signed-in login''s active member');
select results_eq(
  $$ select name from identity.houses order by name $$,
  $$ values ('Test House A') $$,
  'a member sees only their own house');
select is((select count(*)::int from identity.members), 3,
  'a member sees only their own house''s members');

update identity.members set language = 'en', theme = 'dark' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select results_eq(
  $$ select language, theme, updated_by from identity.members where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  $$ values ('en', 'dark', 'aaaaaaaa-0000-4000-8000-000000000001'::uuid) $$,
  'a member can change their own language and theme');

select throws_ok(
  $$ update identity.members set language = 'en' where id = 'aaaaaaaa-0000-4000-8000-000000000002' $$,
  '42501', null, 'a member can''t change another member''s language');

select throws_ok(
  $$ update identity.members set role = 'kid' where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  '42501', null, 'a member can''t change their own role');
select throws_ok(
  $$ update identity.houses set time_zone = 'Europe/London' $$,
  '42501', null, 'a member can''t change the house''s time zone');
select throws_ok(
  $$ insert into identity.members (house_id, display_name, color, role)
     values ('11111111-0000-4000-8000-000000000001', 'New', 6, 'adult') $$,
  '42501', null, 'an admin can''t add an adult directly (adults join with a link)');

select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-00000000000c", "role": "authenticated"}', true);
select is((select count(*)::int from identity.houses), 0,
  'a login with no house sees no houses');

reset role;
select * from finish();
rollback;
