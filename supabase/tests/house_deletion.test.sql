-- Spec 002, T005: deleting and restoring a house (research R7).
begin;
select plan(20);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-00000000005a', 'del-admin-a@example.com'),
  ('b0000000-0000-4000-8000-00000000005b', 'del-adult-a@example.com'),
  ('d0000000-0000-4000-8000-00000000005d', 'del-admin-b@example.com'),
  ('f0000000-0000-4000-8000-00000000005f', 'del-admin-c@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000051', 'DEL House A'),
  ('22222222-0000-4000-8000-000000000052', 'DEL House B'),
  ('33333333-0000-4000-8000-000000000053', 'DEL House C');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000051', '11111111-0000-4000-8000-000000000051',
   'a0000000-0000-4000-8000-00000000005a', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000052', '11111111-0000-4000-8000-000000000051',
   'b0000000-0000-4000-8000-00000000005b', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-000000000053', '11111111-0000-4000-8000-000000000051',
   null, 'Kid A', 3, 'kid'),
  ('bbbbbbbb-0000-4000-8000-000000000051', '22222222-0000-4000-8000-000000000052',
   'd0000000-0000-4000-8000-00000000005d', 'Admin B', 4, 'admin'),
  ('cccccccc-0000-4000-8000-000000000051', '33333333-0000-4000-8000-000000000053',
   'f0000000-0000-4000-8000-00000000005f', 'Admin C', 5, 'admin');

set local role authenticated;

-- A link of House A, made by Admin A.
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-00000000005a", "role": "authenticated"}', true);
insert into identity.invites (house_id, token_hash) values ('11111111-0000-4000-8000-000000000051', sha256('del-a'));

-- ---- Deleting ------------------------------------------------------------------------------

select lives_ok($$ update identity.houses set deleted_at = now() where id = '11111111-0000-4000-8000-000000000051' $$,
  'Admin A deletes House A');
reset role;
select results_eq(
  $$ select display_name, removed_reason, removed_by from identity.members
     where house_id = '11111111-0000-4000-8000-000000000051' and removed_at = (
       select deleted_at from identity.houses where id = '11111111-0000-4000-8000-000000000051')
     order by display_name $$,
  $$ values ('Admin A', 'house_deleted', 'aaaaaaaa-0000-4000-8000-000000000051'::uuid),
            ('Adult A', 'house_deleted', 'aaaaaaaa-0000-4000-8000-000000000051'::uuid),
            ('Kid A', 'house_deleted', 'aaaaaaaa-0000-4000-8000-000000000051'::uuid) $$,
  '002 AC-5.2 deleting a house removes its members, at the same time, by the admin who deleted it');
set local role authenticated;
select is((select count(*)::int from identity.houses), 0,
  '002 AC-5.2 after deleting, its admin no longer sees the house');
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-4000-8000-00000000005b", "role": "authenticated"}', true);
select is_empty($$ select * from identity.invite_preview(sha256('del-a')) $$,
  '002 AC-5.2 a deleted house''s links stop working');

-- Meanwhile Adult A joins House B with a link from Admin B.
select set_config('request.jwt.claims', '{"sub": "d0000000-0000-4000-8000-00000000005d", "role": "authenticated"}', true);
insert into identity.invites (house_id, token_hash) values ('22222222-0000-4000-8000-000000000052', sha256('del-b'));
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-4000-8000-00000000005b", "role": "authenticated"}', true);
select lives_ok($$ select identity.accept_invite(sha256('del-b'), 'Adult A in B', 2::smallint) $$,
  'a member of the deleted house joins another house');
select is_empty($$ select * from identity.restorable_houses() $$,
  'an adult of the deleted house can''t restore it');
select throws_like($$ select identity.restore_house('11111111-0000-4000-8000-000000000051') $$,
  'HOMI_NOT_RESTORABLE%', 'and is refused if they try');

-- ---- Restoring within 30 days ---------------------------------------------------------

select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-00000000005a", "role": "authenticated"}', true);
select results_eq($$ select id, name from identity.restorable_houses() $$,
  $$ values ('11111111-0000-4000-8000-000000000051'::uuid, 'DEL House A') $$,
  '002 AC-5.3 its former admin, without a house, is offered the restore');
select lives_ok($$ select identity.restore_house('11111111-0000-4000-8000-000000000051') $$,
  '002 AC-5.3 a former admin restores it within 30 days');
reset role;
select results_eq(
  $$ select display_name, role, removed_at is null from identity.members
     where house_id = '11111111-0000-4000-8000-000000000051' order by display_name $$,
  $$ values ('Admin A', 'admin', true), ('Adult A', 'adult', false), ('Kid A', 'kid', true) $$,
  '002 AC-5.4 restoring brings back the admin and kids; a member who joined another house stays former');
select is((select deleted_at from identity.houses where id = '11111111-0000-4000-8000-000000000051'), null,
  'the house is back');
select results_eq(
  $$ select action, actor_member_id from platform.audit_log
     where table_name = 'identity.houses' and row_id = '11111111-0000-4000-8000-000000000051'
       and action in ('soft_delete', 'restore') order by id $$,
  $$ values ('soft_delete', 'aaaaaaaa-0000-4000-8000-000000000051'::uuid),
            ('restore', 'aaaaaaaa-0000-4000-8000-000000000051'::uuid) $$,
  'deleting and restoring are in the audit log with who did them');
set local role authenticated;
select lives_ok($$ select identity.restore_house('11111111-0000-4000-8000-000000000051') $$,
  'a second restore of a restored house does nothing (two admins at once)');
select is((select count(*)::int from identity.members where house_id = '11111111-0000-4000-8000-000000000051'
             and removed_at is null), 2, 'Admin A sees the house''s members again');

-- ---- After 30 days ---------------------------------------------------------------------

reset role;
update identity.houses set deleted_at = now() - interval '31 days'
where id = '33333333-0000-4000-8000-000000000053';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "f0000000-0000-4000-8000-00000000005f", "role": "authenticated"}', true);
select is_empty($$ select * from identity.restorable_houses() $$,
  '002 AC-5.5 after 30 days no restore is offered in the app');
select throws_like($$ select identity.restore_house('33333333-0000-4000-8000-000000000053') $$,
  'HOMI_NOT_RESTORABLE%', '002 AC-5.5 after 30 days the app refuses to restore it');
select throws_ok($$ select identity.restore_house_by_owner('33333333-0000-4000-8000-000000000053') $$,
  '42501', null, 'the owner''s restore can''t be called from the app');
reset role;
select lives_ok($$ select identity.restore_house_by_owner('33333333-0000-4000-8000-000000000053') $$,
  '002 AC-5.5 after 30 days only the owner''s function restores it');
select results_eq(
  $$ select h.deleted_at is null, m.removed_at is null from identity.houses h
     join identity.members m on m.house_id = h.id where h.id = '33333333-0000-4000-8000-000000000053' $$,
  $$ values (true, true) $$, 'the owner''s restore brings back the house and its admin');
select throws_like($$ select identity.restore_house_by_owner('33333333-0000-4000-8000-000000000053') $$,
  'HOMI_NOT_RESTORABLE%', 'the owner''s restore refuses a house that isn''t deleted');

select * from finish();
rollback;
