-- Spec 012, T012: the house's look, creating a house with one, and what a
-- signed-out visitor may read of the release switches (data-model.md;
-- research R4). Rows are this test's own, so it passes with or without the
-- seed data.
begin;
select plan(27);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-0000000000a1', 'hl-admin-a@example.com'),
  ('a0000000-0000-4000-8000-0000000000a2', 'hl-adult-a@example.com'),
  ('b0000000-0000-4000-8000-0000000000b1', 'hl-admin-b@example.com'),
  ('c0000000-0000-4000-8000-0000000000c1', 'hl-creator@example.com'),
  ('c0000000-0000-4000-8000-0000000000c2', 'hl-creator-old@example.com'),
  ('c0000000-0000-4000-8000-0000000000c3', 'hl-stranger@example.com');

insert into identity.houses (id, name, accent_palette) values
  ('11111111-0000-4000-8000-0000000000a0', 'HL House A', 'rose'),
  ('22222222-0000-4000-8000-0000000000b0', 'HL House B', 'slate');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-0000000000a1', '11111111-0000-4000-8000-0000000000a0',
   'a0000000-0000-4000-8000-0000000000a1', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-0000000000a2', '11111111-0000-4000-8000-0000000000a0',
   'a0000000-0000-4000-8000-0000000000a2', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-0000000000a3', '11111111-0000-4000-8000-0000000000a0',
   null, 'Kid A', 3, 'kid'),
  ('bbbbbbbb-0000-4000-8000-0000000000b1', '22222222-0000-4000-8000-0000000000b0',
   'b0000000-0000-4000-8000-0000000000b1', 'Admin B', 4, 'admin');

-- ---- The column -------------------------------------------------------------------

-- The column's default is what fills it in for houses that were already there.
select results_eq(
  $$ select look, accent_palette from identity.houses
     where id in ('11111111-0000-4000-8000-0000000000a0', '22222222-0000-4000-8000-0000000000b0')
     order by name $$,
  $$ values ('ocean', 'rose'), ('ocean', 'slate') $$,
  '012 AC-2.4 a house from before is on ocean, whatever its accent colour');
select col_not_null('identity', 'houses', 'look', 'every house has a look');
select throws_ok($$ update identity.houses set look = 'teal'
                    where id = '11111111-0000-4000-8000-0000000000a0' $$,
  '23514', null, 'a look is ocean or night, nothing else');
select throws_ok($$ update identity.houses set look = null
                    where id = '11111111-0000-4000-8000-0000000000a0' $$,
  '23502', null, 'a house can''t be without a look');

-- ---- Who may change it --------------------------------------------------------------

-- As Adult A, who isn't an admin.
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-0000000000a2", "email": "hl-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ update identity.houses set look = 'night'
                   where id = '11111111-0000-4000-8000-0000000000a0' $$,
  '012 AC-2.5 an adult of the house can change its look, without being an admin');
select is((select look from identity.houses where id = '11111111-0000-4000-8000-0000000000a0'), 'night',
  'the new look is saved');

-- As House B's adult: the update finds no house to change.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-0000000000b1", "email": "hl-admin-b@example.com", "role": "authenticated"}', true);
update identity.houses set look = 'ocean' where id = '11111111-0000-4000-8000-0000000000a0';
reset role;
select is((select look from identity.houses where id = '11111111-0000-4000-8000-0000000000a0'), 'night',
  '012 AC-2.5 another house''s adult changes nothing');

-- A kid has no login (their member row has no user), so what's tried is a
-- login that belongs to no member, and a signed-out visitor.
select is((select user_id from identity.members where id = 'aaaaaaaa-0000-4000-8000-0000000000a3'), null,
  '012 AC-2.5 a kid has no login to change it with');
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-0000000000c3", "email": "hl-stranger@example.com", "role": "authenticated"}', true);
set local role authenticated;
update identity.houses set look = 'ocean' where id = '11111111-0000-4000-8000-0000000000a0';
reset role;
select is((select look from identity.houses where id = '11111111-0000-4000-8000-0000000000a0'), 'night',
  '012 AC-2.5 someone without a house changes nothing');
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ update identity.houses set look = 'ocean' $$,
  '42501', null, '012 AC-2.5 a visitor can''t change a look');
reset role;

select results_eq(
  $$ select action, actor_member_id, before ->> 'look', after ->> 'look' from platform.audit_log
     where table_name = 'identity.houses' and row_id = '11111111-0000-4000-8000-0000000000a0'
       and action = 'update' $$,
  $$ values ('update', 'aaaaaaaa-0000-4000-8000-0000000000a2'::uuid, 'ocean', 'night') $$,
  'the change is in the audit log once, with who made it, before and after');

-- ---- Creating a house ------------------------------------------------------------------

select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-0000000000c1", "email": "hl-creator@example.com", "role": "authenticated"}', true);
set local role authenticated;
select throws_like($$ select * from identity.create_house('Mine', null, 'teal', 'night', 'Me', 2::smallint) $$,
  'HOMI_NOT_ON_ALLOWLIST%', 'with a look, someone not on the allowlist can''t create a house');
select throws_like($$ select * from identity.create_house('Mine', null, 'teal', 'Me', 2::smallint) $$,
  'HOMI_NOT_ON_ALLOWLIST%', 'without one, as before');
reset role;
insert into platform.house_creators (email) values
  ('hl-creator@example.com'), ('hl-creator-old@example.com'), ('hl-admin-b@example.com');
set local role authenticated;

select throws_ok($$ select * from identity.create_house('Mine', null, 'teal', 'purple', 'Me', 2::smallint) $$,
  '23514', null, 'a house can''t be created with an unknown look');
select lives_ok($$ select * from identity.create_house('Night house', '🌙', 'rose', 'night', 'Creator', 2::smallint) $$,
  'someone on the allowlist creates a house with a look');
select throws_like($$ select * from identity.create_house('Second', null, 'teal', 'night', 'Me', 2::smallint) $$,
  'HOMI_ALREADY_IN_HOUSE%', 'a member can''t create a second house');

-- The old version still works, and makes a house on Ocean.
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-0000000000c2", "email": "hl-creator-old@example.com", "role": "authenticated"}', true);
select lives_ok($$ select * from identity.create_house('Old way house', null, 'amber', 'Creator', 3::smallint) $$,
  'the five-argument version still creates a house');
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-0000000000b1", "email": "hl-admin-b@example.com", "role": "authenticated"}', true);
select throws_like($$ select * from identity.create_house('Second', null, 'teal', 'Me', 2::smallint) $$,
  'HOMI_ALREADY_IN_HOUSE%', 'and still refuses a second one');
reset role;

select results_eq(
  $$ select h.name, h.emoji, h.accent_palette, h.look, m.display_name, m.role, m.color, m.user_id::text,
            h.created_by = m.id
     from identity.houses h join identity.members m on m.house_id = h.id
     where h.name in ('Night house', 'Old way house') order by h.name $$,
  $$ values ('Night house', '🌙', 'rose', 'night', 'Creator', 'admin', 2::smallint,
             'c0000000-0000-4000-8000-0000000000c1', true),
            ('Old way house', null, 'amber', 'ocean', 'Creator', 'admin', 3::smallint,
             'c0000000-0000-4000-8000-0000000000c2', true) $$,
  'each house has what was asked for, and its creator as its only member and admin');
select is(has_function_privilege('anon', 'identity.create_house(text,text,text,text,text,smallint)', 'execute'), false,
  'signed-out visitors can''t create a house with a look');

-- ---- The release switch and visitors ------------------------------------------------

select set_config('homi_test.switches', (select count(*)::text from platform.release_switches), true);
select is((select enabled_in_production from platform.release_switches where feature = 'look'), false,
  'the look switch starts off');
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select results_eq($$ select feature, enabled_in_production from platform.release_switches $$,
  $$ values ('look', false) $$,
  '012 AC-6.2 a visitor reads the look switch and no other, and can''t change it');
select throws_ok($$ select updated_at from platform.release_switches $$,
  '42501', null, '012 AC-6.2 a visitor reads only the switch''s name and value');
select throws_ok($$ update platform.release_switches set enabled_in_production = true where feature = 'look' $$,
  '42501', null, '012 AC-6.2 a visitor can''t turn it on');
select throws_ok($$ insert into platform.release_switches (feature) values ('hl-test') $$,
  '42501', null, '012 AC-6.2 a visitor can''t add a switch');
select throws_ok($$ select * from identity.houses $$,
  '42501', null, 'a visitor still can''t read houses');
reset role;

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-0000000000a2", "email": "hl-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::text from platform.release_switches), current_setting('homi_test.switches'),
  'signed-in people still read every switch');

select * from finish();
rollback;
