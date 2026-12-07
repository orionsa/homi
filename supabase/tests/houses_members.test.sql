-- Spec 002, T002: new house and member fields, invite links, setup steps, the
-- allowlist and the `houses` switch (data-model.md). Rows are this test's own,
-- so it passes with or without the seed data.
begin;
select plan(34);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000002a', 'hm-admin-a@example.com'),
  ('b0000000-0000-4000-8000-00000000002b', 'hm-adult-a@example.com'),
  ('d0000000-0000-4000-8000-00000000002d', 'hm-admin-b@example.com'),
  ('c0000000-0000-4000-8000-00000000002c', 'hm-newcomer@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000021', 'HM House A'),
  ('22222222-0000-4000-8000-000000000022', 'HM House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000021', '11111111-0000-4000-8000-000000000021',
   'a0000000-0000-4000-8000-00000000002a', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000022', '11111111-0000-4000-8000-000000000021',
   'b0000000-0000-4000-8000-00000000002b', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-000000000023', '11111111-0000-4000-8000-000000000021',
   null, 'Kid A', 3, 'kid'),
  ('bbbbbbbb-0000-4000-8000-000000000021', '22222222-0000-4000-8000-000000000022',
   'd0000000-0000-4000-8000-00000000002d', 'Admin B', 4, 'admin');

-- ---- New fields -------------------------------------------------------------------

select throws_ok($$ update identity.houses set emoji = repeat('x', 17)
                    where id = '11111111-0000-4000-8000-000000000021' $$,
  '23514', null, 'a house emoji is at most 16 characters');
select throws_ok($$ update identity.houses set cover_photo_path = ''
                    where id = '11111111-0000-4000-8000-000000000021' $$,
  '23514', null, 'a cover photo path is never empty');
select lives_ok($$ update identity.houses set emoji = '🏡'
                   where id = '11111111-0000-4000-8000-000000000021' $$,
  'a house can have an emoji');
select throws_ok($$ update identity.members set birth_date = '2000-01-01'
                    where id = 'aaaaaaaa-0000-4000-8000-000000000022' $$,
  '23514', null, 'only kids have a birth date');
select lives_ok($$ update identity.members set birth_date = '2018-05-01'
                   where id = 'aaaaaaaa-0000-4000-8000-000000000023' $$,
  'a kid can have a birth date');
select throws_ok($$ update identity.members set birth_date = current_date + 1
                    where id = 'aaaaaaaa-0000-4000-8000-000000000023' $$,
  '23514', null, 'a birth date can''t be in the future');
select throws_ok($$ insert into identity.members (house_id, display_name, color, role, removed_at)
                    values ('11111111-0000-4000-8000-000000000021', 'X', 5, 'kid', now()) $$,
  '23514', null, 'a removed member always has a reason');
select throws_ok($$ insert into identity.members (house_id, display_name, color, role, removed_at, removed_reason)
                    values ('11111111-0000-4000-8000-000000000021', 'X', 5, 'kid', now(), 'gone') $$,
  '23514', null, 'the reason is removed, left or house_deleted');

-- ---- Invites -------------------------------------------------------------------------

-- As Admin A.
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-00000000002a", "email": "hm-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$ insert into identity.invites (house_id, token_hash)
                   values ('11111111-0000-4000-8000-000000000021', sha256('hm-token-1')) $$,
  'an admin creates an invite');
select results_eq(
  $$ select expires_at = created_at + interval '7 days', created_by from identity.invites
     where token_hash = sha256('hm-token-1') $$,
  $$ values (true, 'aaaaaaaa-0000-4000-8000-000000000021'::uuid) $$,
  'an invite expires 7 days after it''s made and records who made it');
select throws_ok($$ insert into identity.invites (house_id, token_hash)
                    values ('11111111-0000-4000-8000-000000000021', '\x01'::bytea) $$,
  '23514', null, 'a token hash is 32 bytes');
select throws_ok($$ insert into identity.invites (house_id, token_hash, expires_at)
                    values ('11111111-0000-4000-8000-000000000021', sha256('hm-token-x'), now() + interval '1 year') $$,
  '42501', null, 'an admin can''t choose the expiry');
select throws_ok($$ update identity.invites set used_at = now() where token_hash = sha256('hm-token-1') $$,
  '42501', null, 'an admin can''t mark a link used');
select lives_ok($$ update identity.invites set cancelled_at = now() where token_hash = sha256('hm-token-1') $$,
  'an admin cancels a link');
select is((select cancelled_by from identity.invites where token_hash = sha256('hm-token-1')),
  'aaaaaaaa-0000-4000-8000-000000000021'::uuid, 'cancelling records who cancelled');
select throws_like($$ update identity.invites set cancelled_at = null where token_hash = sha256('hm-token-1') $$,
  'HOMI_NOT_ALLOWED%', 'a cancelled link stays cancelled');
select throws_ok($$ insert into identity.invites (house_id, token_hash)
                    values ('22222222-0000-4000-8000-000000000022', sha256('hm-token-2')) $$,
  '42501', null, '002 AC-6.2 an admin can''t create an invite for another house');

-- As Adult A: no invites at all.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-00000000002b", "email": "hm-adult-a@example.com", "role": "authenticated"}', true);
select is((select count(*)::int from identity.invites), 0, 'an adult sees no invites');
select throws_ok($$ insert into identity.invites (house_id, token_hash)
                    values ('11111111-0000-4000-8000-000000000021', sha256('hm-token-3')) $$,
  '42501', null, 'an adult can''t create an invite');

-- ---- Setup steps ---------------------------------------------------------------

select lives_ok($$ insert into identity.setup_steps (house_id, step, member_id)
                   values ('11111111-0000-4000-8000-000000000021', 'you', 'aaaaaaaa-0000-4000-8000-000000000022') $$,
  'a member marks their own "you" step');
select throws_ok($$ insert into identity.setup_steps (house_id, step, member_id)
                    values ('11111111-0000-4000-8000-000000000021', 'you', 'aaaaaaaa-0000-4000-8000-000000000021') $$,
  '42501', null, 'a member can''t mark someone else''s "you" step');
select throws_ok($$ insert into identity.setup_steps (house_id, step)
                    values ('11111111-0000-4000-8000-000000000021', 'members') $$,
  '42501', null, 'an adult can''t mark the house''s "members" step');

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-00000000002a", "email": "hm-admin-a@example.com", "role": "authenticated"}', true);
select lives_ok($$ insert into identity.setup_steps (house_id, step)
                   values ('11111111-0000-4000-8000-000000000021', 'members') $$,
  'an admin marks the house''s "members" step');
select throws_ok($$ insert into identity.setup_steps (house_id, step)
                    values ('11111111-0000-4000-8000-000000000021', 'members') $$,
  '23505', null, 'a step is finished once');
select throws_ok($$ insert into identity.setup_steps (house_id, step, member_id)
                    values ('11111111-0000-4000-8000-000000000021', 'members', 'aaaaaaaa-0000-4000-8000-000000000021') $$,
  '23514', null, 'the "members" step belongs to the house, not a member');
select throws_ok($$ update identity.setup_steps set finished_at = now() $$,
  '42501', null, 'a finished step isn''t changed');

-- As Admin B: nothing of House A.
select set_config('request.jwt.claims',
  '{"sub": "d0000000-0000-4000-8000-00000000002d", "email": "hm-admin-b@example.com", "role": "authenticated"}', true);
select is((select count(*)::int from identity.invites), 0,
  '002 AC-6.2 an admin of another house sees none of its invites');
select is((select count(*)::int from identity.setup_steps), 0,
  '002 AC-6.2 a member of another house sees none of its setup steps');
select throws_ok($$ insert into identity.setup_steps (house_id, step)
                    values ('11111111-0000-4000-8000-000000000021', 'members') $$,
  '42501', null, '002 AC-6.2 a member of another house can''t mark its steps');

-- ---- Who may create a house --------------------------------------------------------

select throws_ok($$ select * from platform.house_creators $$,
  '42501', null, 'the allowlist can''t be read by signed-in people');

select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-00000000002c", "email": "HM-Newcomer@example.com", "role": "authenticated"}', true);
select is(platform.may_create_house(), false, 'someone not on the allowlist may not create a house');
reset role;
insert into platform.house_creators (email) values ('hm-newcomer@example.com');
set local role authenticated;
select is(platform.may_create_house(), true,
  'someone on the allowlist may create a house (email compared in lower case)');
reset role;
select throws_ok($$ insert into platform.house_creators (email) values ('Mixed@Example.com') $$,
  '23514', null, 'allowlist addresses are stored in lower case');

-- ---- Release switch ------------------------------------------------------------------

select results_eq($$ select enabled_in_production from platform.release_switches where feature = 'houses' $$,
  $$ values (false) $$, 'the houses switch exists and starts off');

select * from finish();
rollback;
