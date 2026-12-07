-- Spec 002, T004: creating a house and joining one with an invite link
-- (data-model.md "Functions"; research R2, R5, R8).
begin;
select plan(29);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000004a', 'fd-admin-a@example.com'),
  ('c0000000-0000-4000-8000-00000000004c', 'fd-creator@example.com'),
  ('c0000000-0000-4000-8000-00000000004d', 'fd-joiner@example.com'),
  ('c0000000-0000-4000-8000-00000000004e', 'fd-late@example.com');

insert into identity.houses (id, name, emoji) values
  ('11111111-0000-4000-8000-000000000041', 'FD House A', '🏠');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000041', '11111111-0000-4000-8000-000000000041',
   'a0000000-0000-4000-8000-00000000004a', 'Admin A', 1, 'admin');

-- Invite links of House A, made by Admin A the way the app does: one valid,
-- one cancelled, and one made to look 8 days old.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-00000000004a", "email": "fd-admin-a@example.com", "role": "authenticated"}', true);
insert into identity.invites (house_id, token_hash) values
  ('11111111-0000-4000-8000-000000000041', sha256('fd-valid')),
  ('11111111-0000-4000-8000-000000000041', sha256('fd-expired')),
  ('11111111-0000-4000-8000-000000000041', sha256('fd-cancelled')),
  ('11111111-0000-4000-8000-000000000041', sha256('fd-second'));
update identity.invites set cancelled_at = now() where token_hash = sha256('fd-cancelled');
reset role;
update identity.invites set expires_at = now() - interval '1 day' where token_hash = sha256('fd-expired');
set local role authenticated;

-- ---- Creating a house -------------------------------------------------------------------

select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-00000000004c", "email": "fd-creator@example.com", "role": "authenticated"}', true);

select throws_like($$ select * from identity.create_house('Mine', null, 'teal', 'Me', 2::smallint) $$,
  'HOMI_NOT_ON_ALLOWLIST%', '002 AC-1.10 someone not on the allowlist can''t create a house');

reset role;
insert into platform.house_creators (email) values ('fd-creator@example.com');
set local role authenticated;

create temporary table created on commit drop as
  select * from identity.create_house('Creator''s house', '🏡', 'rose', 'Creator', 2::smallint);
-- (a temporary table needs no grants for its own creator; read it as postgres below)

reset role;
select results_eq(
  $$ select h.name, h.emoji, h.accent_palette, m.display_name, m.role, m.color,
            m.user_id = 'c0000000-0000-4000-8000-00000000004c'
     from created c join identity.houses h on h.id = c.house_id join identity.members m on m.id = c.member_id $$,
  $$ values ('Creator''s house', '🏡', 'rose', 'Creator', 'admin', 2::smallint, true) $$,
  'creating a house makes the creator its only member, as admin');
select is((select count(*)::int from identity.members m join created c on m.house_id = c.house_id), 1,
  'the new house has exactly one member');
select results_eq(
  $$ select a.table_name, a.action, a.actor_member_id = c.member_id
     from platform.audit_log a join created c on a.house_id = c.house_id order by a.id $$,
  $$ values ('identity.houses', 'insert', true), ('identity.members', 'insert', true) $$,
  '002 AC-6.4 creating a house is in the audit log, by the new member');
select results_eq(
  $$ select h.created_by = c.member_id from identity.houses h join created c on h.id = c.house_id $$,
  $$ values (true) $$, 'the house records its first member as its creator');

set local role authenticated;
select throws_like($$ select * from identity.create_house('Second', null, 'teal', 'Me', 2::smallint) $$,
  'HOMI_ALREADY_IN_HOUSE%', 'a member can''t create a second house');

-- ---- What a newcomer sees ----------------------------------------------------------

select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-00000000004d", "email": "fd-joiner@example.com", "role": "authenticated"}', true);

select is((select count(*)::int from identity.houses), 0, '002 AC-6.3 a newcomer sees no house');
select is((select count(*)::int from identity.members), 0, '002 AC-6.3 a newcomer sees no member');
select is((select count(*)::int from identity.invites), 0, '002 AC-6.3 a newcomer sees no invite');
select results_eq($$ select * from identity.invite_preview(sha256('fd-valid')) $$,
  $$ values ('FD House A', '🏠', 'Admin A') $$,
  '002 AC-6.3 a valid link shows only the house name, emoji and inviter''s name');
select is_empty($$ select * from identity.invite_preview(sha256('fd-expired')) $$, 'an expired link shows nothing');
select is_empty($$ select * from identity.invite_preview(sha256('fd-cancelled')) $$, 'a cancelled link shows nothing');
select is_empty($$ select * from identity.invite_preview(sha256('fd-unknown')) $$, 'an unknown link shows nothing');
select throws_like($$ select identity.accept_invite(sha256('fd-expired'), 'Joiner', 3::smallint) $$,
  'HOMI_INVITE_INVALID%', 'an expired link can''t be used');
select throws_like($$ select identity.accept_invite(sha256('fd-cancelled'), 'Joiner', 3::smallint) $$,
  'HOMI_INVITE_INVALID%', 'a cancelled link can''t be used');

-- ---- Joining ---------------------------------------------------------------------------------

select lives_ok($$ select identity.accept_invite(sha256('fd-valid'), 'Joiner', 3::smallint) $$,
  'a newcomer joins with a valid link');
reset role;
select results_eq(
  $$ select m.role, m.display_name, m.house_id from identity.members m
     where m.user_id = 'c0000000-0000-4000-8000-00000000004d' $$,
  $$ values ('adult', 'Joiner', '11111111-0000-4000-8000-000000000041'::uuid) $$,
  'joining makes an adult of the link''s house');
select results_eq(
  $$ select i.used_at is not null, i.used_by = m.id from identity.invites i
     join identity.members m on m.user_id = 'c0000000-0000-4000-8000-00000000004d'
     where i.token_hash = sha256('fd-valid') $$,
  $$ values (true, true) $$, 'joining uses the link up');
select results_eq(
  $$ select a.action, a.actor_member_id = m.id from platform.audit_log a
     join identity.members m on m.user_id = 'c0000000-0000-4000-8000-00000000004d'
     where a.table_name = 'identity.members' and a.row_id = m.id $$,
  $$ values ('insert', true) $$, '002 AC-6.4 joining is in the audit log, by the new member');
select results_eq(
  $$ select a.action, a.actor_member_id = m.id from platform.audit_log a
     join identity.members m on m.user_id = 'c0000000-0000-4000-8000-00000000004d'
     join identity.invites i on i.token_hash = sha256('fd-valid')
     where a.table_name = 'identity.invites' and a.row_id = i.id and a.action = 'update' $$,
  $$ values ('update', true) $$, 'using the link is in the audit log, by the new member');

set local role authenticated;
select throws_like($$ select identity.accept_invite(sha256('fd-valid'), 'Again', 3::smallint) $$,
  'HOMI_ALREADY_IN_HOUSE%', 'a member can''t join another house');

select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-00000000004e", "email": "fd-late@example.com", "role": "authenticated"}', true);
select is_empty($$ select * from identity.invite_preview(sha256('fd-valid')) $$, 'a used link shows nothing');
select throws_like($$ select identity.accept_invite(sha256('fd-valid'), 'Late', 3::smallint) $$,
  'HOMI_INVITE_INVALID%', '002 AC-2.6 a used link can''t be used twice');

-- Joining without a colour gets the lowest one nobody uses (Admin A has 1, Joiner 3).
select lives_ok($$ select identity.accept_invite(sha256('fd-second'), 'Late', null) $$,
  'joining without choosing a colour works');
reset role;
select is((select color::int from identity.members where user_id = 'c0000000-0000-4000-8000-00000000004e'), 2,
  'a joiner gets the lowest colour no active member uses');
set local role authenticated;

-- ---- Changes by members are logged with who did them ------------------------------

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-00000000004a", "email": "fd-admin-a@example.com", "role": "authenticated"}', true);
update identity.members set role = 'admin'
where user_id = 'c0000000-0000-4000-8000-00000000004d';
reset role;
select results_eq(
  $$ select a.action, a.actor_member_id, a.before ->> 'role', a.after ->> 'role' from platform.audit_log a
     join identity.members m on m.user_id = 'c0000000-0000-4000-8000-00000000004d'
     where a.table_name = 'identity.members' and a.row_id = m.id and a.action = 'update' $$,
  $$ values ('update', 'aaaaaaaa-0000-4000-8000-000000000041'::uuid, 'adult', 'admin') $$,
  '002 AC-6.4 a role change is in the audit log with who made it, before and after');

-- ---- Nobody else can call these --------------------------------------------------------

select is(has_function_privilege('anon', 'identity.create_house(text,text,text,text,smallint)', 'execute'), false,
  'signed-out visitors can''t create a house');
select is(has_function_privilege('anon', 'identity.accept_invite(bytea,text,smallint)', 'execute'), false,
  'signed-out visitors can''t join a house');
select is(has_function_privilege('anon', 'identity.invite_preview(bytea)', 'execute'), false,
  'signed-out visitors can''t look up invites');

select * from finish();
rollback;
