-- Spec 005, T002: the shopping schema's rules (specs/005-shopping/data-model.md;
-- research R1, R3, R4, R6). Rows are this test's own, so it passes with or
-- without the seed data.
begin;
select plan(82);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000051', 'shop-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000051', 'shop-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000051', 'shop-admin-b@example.com'),
  ('c0000000-0000-4000-8000-000000000051', 'shop-newcomer@example.com'),
  ('e0000000-0000-4000-8000-000000000051', 'shop-removed@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000051', 'Shop House A'),
  ('22222222-0000-4000-8000-000000000052', 'Shop House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000051', '11111111-0000-4000-8000-000000000051',
   'a0000000-0000-4000-8000-000000000051', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000052', '11111111-0000-4000-8000-000000000051',
   'b0000000-0000-4000-8000-000000000051', 'Adult A', 2, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000051', '22222222-0000-4000-8000-000000000052',
   'd0000000-0000-4000-8000-000000000051', 'Admin B', 4, 'admin');
insert into identity.members (id, house_id, user_id, display_name, color, role, removed_at, removed_reason) values
  ('aaaaaaaa-0000-4000-8000-000000000054', '11111111-0000-4000-8000-000000000051',
   'e0000000-0000-4000-8000-000000000051', 'Removed A', 5, 'adult', now(), 'removed');

-- Money's categories, so the Supermarket list has one (research R6).
select finance.add_default_categories('11111111-0000-4000-8000-000000000051');

-- ---- The Supermarket list (AC-3.7) --------------------------------------------------

select shopping.add_main_list('11111111-0000-4000-8000-000000000051', (
  select id from finance.categories
  where house_id = '11111111-0000-4000-8000-000000000051' and default_key = 'supermarket'));
select shopping.add_main_list('22222222-0000-4000-8000-000000000052', null);

select results_eq(
  $$ select l.kind, l.is_main, l.name, c.default_key
     from shopping.lists l left join finance.categories c on c.id = l.category_id
     where l.house_id = '11111111-0000-4000-8000-000000000051' $$,
  $$ values ('recurring', true, null::text, 'supermarket') $$,
  '005 AC-3.7 add_main_list gives a house its Supermarket list, with the Supermarket category');
select is((select count(*)::int from shopping.trips t
           join shopping.lists l on l.id = t.list_id
           where l.house_id = '11111111-0000-4000-8000-000000000051' and t.finished_at is null), 1,
  '005 AC-3.7 the Supermarket list starts with a current list');
select shopping.add_main_list('11111111-0000-4000-8000-000000000051', null);
select is((select count(*)::int from shopping.lists where house_id = '11111111-0000-4000-8000-000000000051'), 1,
  '005 AC-3.7 adding the Supermarket list again adds nothing');
select is((select category_id from shopping.lists where house_id = '22222222-0000-4000-8000-000000000052'), null,
  '005 AC-3.7 a house without a Supermarket category gets a list with no category');

-- Fixture rows: House A's main list and its trip; House B's too.
create temp table ids as select
  (select id from shopping.lists where house_id = '11111111-0000-4000-8000-000000000051') as list_a,
  (select id from shopping.trips where house_id = '11111111-0000-4000-8000-000000000051') as trip_a,
  (select id from shopping.lists where house_id = '22222222-0000-4000-8000-000000000052') as list_b,
  (select id from shopping.trips where house_id = '22222222-0000-4000-8000-000000000052') as trip_b;
grant select on ids to authenticated;

insert into shopping.regular_items (id, house_id, list_id, name, group_key) values
  ('3a000000-0000-4000-8000-000000000051', '11111111-0000-4000-8000-000000000051', (select list_a from ids), 'Milk', 'dairy'),
  ('3b000000-0000-4000-8000-000000000051', '22222222-0000-4000-8000-000000000052', (select list_b from ids), 'Milk', 'dairy');
insert into shopping.trip_items (id, house_id, trip_id, name, group_key) values
  ('4a000000-0000-4000-8000-000000000051', '11111111-0000-4000-8000-000000000051', (select trip_a from ids), 'Milk', 'dairy'),
  ('4b000000-0000-4000-8000-000000000051', '22222222-0000-4000-8000-000000000052', (select trip_b from ids), 'Bread', 'bakery');

-- ---- Lists ------------------------------------------------------------------------

select throws_ok($$ insert into shopping.lists (house_id, kind) values ('11111111-0000-4000-8000-000000000051', 'weekly') $$,
  '23514', null, 'a list is recurring or quick');
select throws_ok($$ insert into shopping.lists (house_id, kind, is_main, name) values ('11111111-0000-4000-8000-000000000051', 'recurring', true, 'Second') $$,
  '23505', null, 'a house has one Supermarket list');
select throws_ok($$ insert into shopping.lists (house_id, kind, is_main) values ('11111111-0000-4000-8000-000000000051', 'quick', true) $$,
  '23514', null, 'the Supermarket list is a recurring list');
select throws_ok($$ insert into shopping.lists (house_id, kind) values ('11111111-0000-4000-8000-000000000051', 'recurring') $$,
  '23514', null, 'a recurring list other than Supermarket needs a name');
select lives_ok($$ insert into shopping.lists (house_id, kind) values ('11111111-0000-4000-8000-000000000051', 'quick') $$,
  'a quick list needs no name');
select throws_ok($$ insert into shopping.lists (house_id, kind, name) values ('11111111-0000-4000-8000-000000000051', 'recurring', repeat('x', 41)) $$,
  '23514', null, 'a list name is at most 40 characters');
select throws_ok($$ insert into shopping.lists (house_id, kind, name) values ('11111111-0000-4000-8000-000000000051', 'recurring', ' Pharmacy') $$,
  '23514', null, 'a list name is stored trimmed');
select lives_ok($$ insert into shopping.lists (house_id, kind, name) values ('11111111-0000-4000-8000-000000000051', 'recurring', 'Pharmacy') $$,
  'a recurring list with a name');
select throws_ok($$ insert into shopping.lists (house_id, kind, name) values ('11111111-0000-4000-8000-000000000051', 'recurring', 'PHARMACY') $$,
  '23505', null, 'a list name is unique in the house ignoring case');
select lives_ok($$ insert into shopping.lists (house_id, kind, name) values ('22222222-0000-4000-8000-000000000052', 'recurring', 'Pharmacy') $$,
  'another house can use the same list name');
select throws_ok($$ insert into shopping.lists (house_id, kind, category_id) values ('11111111-0000-4000-8000-000000000051', 'quick', gen_random_uuid()) $$,
  '23514', null, 'a quick list has no category');
select throws_ok($$ insert into shopping.lists (house_id, kind, name, archived_at) values ('11111111-0000-4000-8000-000000000051', 'recurring', 'Old', now()) $$,
  '23514', null, 'only quick lists are archived');
select throws_ok($$ update shopping.lists set deleted_at = now() where id = (select list_a from ids) $$,
  '23514', null, 'the Supermarket list can''t be deleted');
select lives_ok($$ update shopping.lists set deleted_at = now() where name = 'Pharmacy' and house_id = '11111111-0000-4000-8000-000000000051' $$,
  'another recurring list can be deleted');
select lives_ok($$ insert into shopping.lists (house_id, kind, name) values ('11111111-0000-4000-8000-000000000051', 'recurring', 'pharmacy') $$,
  'a deleted list''s name can be used again');
select throws_ok($$ update shopping.lists set is_main = false where id = (select list_a from ids) $$,
  '23514', null, 'the Supermarket list stays the Supermarket list, so it can''t be deleted in two steps');
select throws_ok($$ update shopping.lists set kind = 'recurring', name = 'Now recurring'
                    where kind = 'quick' and house_id = '11111111-0000-4000-8000-000000000051' $$,
  '23514', null, 'a list''s kind never changes');

-- ---- Regular items ----------------------------------------------------------------

select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select list_a from ids), 'MILK', 'dairy') $$,
  '23505', null, 'a regular item''s name is unique in its list ignoring case');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select list_a from ids), repeat('x', 61), 'dairy') $$,
  '23514', null, 'a regular item''s name is at most 60 characters');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select list_a from ids), 'Oat  milk', 'dairy') $$,
  '23514', null, 'a regular item''s name has no double spaces inside');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select list_a from ids), 'Oat milk', 'milk') $$,
  '23514', null, 'a regular item''s group is one of the 12 groups');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key, default_quantity)
                    values ('11111111-0000-4000-8000-000000000051', (select list_a from ids), 'Oat milk', 'dairy', repeat('2', 21)) $$,
  '23514', null, 'a default quantity is at most 20 characters');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select list_b from ids), 'Oat milk', 'dairy') $$,
  '23503', null, '005 AC-8.1 a regular item can''t be put on another house''s list');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051',
                      (select id from shopping.lists where kind = 'quick' and house_id = '11111111-0000-4000-8000-000000000051'), 'Oat milk', 'dairy') $$,
  '23514', null, 'regular items belong to recurring lists only');
select throws_ok($$ insert into shopping.regular_items (house_id, list_id, name, group_key, default_quantity)
                    values ('11111111-0000-4000-8000-000000000051', (select list_a from ids), 'Oat milk', 'dairy', ' 2') $$,
  '23514', null, 'a default quantity is stored trimmed');

-- ---- Trips ------------------------------------------------------------------------

select throws_ok($$ insert into shopping.trips (house_id, list_id) values ('11111111-0000-4000-8000-000000000051', (select list_a from ids)) $$,
  '23505', null, 'a list has one current list at a time');
select throws_ok($$ insert into shopping.trips (house_id, list_id) values ('11111111-0000-4000-8000-000000000051',
                    (select id from shopping.lists where house_id = '22222222-0000-4000-8000-000000000052' and name = 'Pharmacy')) $$,
  '23503', null, '005 AC-8.1 a trip can''t belong to another house''s list');
select throws_ok($$ update shopping.trips set finished_at = now() where id = (select trip_a from ids) $$,
  '23514', null, 'a trip is finished with its store, both amounts and who, together');
select throws_ok($$ update shopping.trips set going_by = 'aaaaaaaa-0000-4000-8000-000000000051' where id = (select trip_a from ids) $$,
  '23514', null, 'going shopping has who and since, together');
select throws_ok($$ update shopping.trips set going_by = 'bbbbbbbb-0000-4000-8000-000000000051', going_since = now() where id = (select trip_a from ids) $$,
  '23503', null, '005 AC-8.1 a member of another house can''t be going shopping on a list');
select throws_ok($$ update shopping.trips set finished_at = now(), finished_by = 'aaaaaaaa-0000-4000-8000-000000000051',
                    store_id = gen_random_uuid(), must_amount = -1, not_must_amount = 0 where id = (select trip_a from ids) $$,
  '23514', null, 'a receipt amount is 0 or more');
select throws_ok($$ update shopping.trips set finished_at = now(), finished_by = 'aaaaaaaa-0000-4000-8000-000000000051',
                    store_id = gen_random_uuid(), must_amount = 1000000000, not_must_amount = 0 where id = (select trip_a from ids) $$,
  '23514', null, 'a receipt amount is at most ₪9,999,999.99');
select throws_ok($$ update shopping.trips set finished_at = now(), finished_by = 'bbbbbbbb-0000-4000-8000-000000000051',
                    store_id = gen_random_uuid(), must_amount = 0, not_must_amount = 0 where id = (select trip_a from ids) $$,
  '23503', null, '005 AC-8.1 a member of another house can''t finish a house''s trip');

-- ---- Trip items -------------------------------------------------------------------

select throws_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select trip_a from ids), 'milk', 'dairy') $$,
  '23505', null, 'the same name is on a list once, ignoring case');
select throws_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select trip_b from ids), 'Eggs', 'dairy') $$,
  '23503', null, '005 AC-8.1 an item can''t be put on another house''s list');
select throws_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key, regular_item_id)
                    values ('11111111-0000-4000-8000-000000000051', (select trip_a from ids), 'Eggs', 'dairy', '3b000000-0000-4000-8000-000000000051') $$,
  '23503', null, '005 AC-8.1 an item can''t come from another house''s regular item');
select throws_ok($$ update shopping.trip_items set checked_at = now(), checked_by = 'bbbbbbbb-0000-4000-8000-000000000051'
                    where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23503', null, '005 AC-8.1 a member of another house can''t check an item');
select throws_ok($$ update shopping.trip_items set checked_at = now() where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23514', null, 'checked has who and when, together');
select throws_ok($$ update shopping.trip_items set quantity = repeat('1', 21) where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23514', null, 'a quantity is at most 20 characters');
select throws_ok($$ update shopping.trip_items set note = repeat('n', 101) where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23514', null, 'a note is at most 100 characters');
select throws_ok($$ update shopping.trip_items set note = 'x' || repeat(' ', 150) || 'y' where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23514', null, 'a note''s limit counts spaces too');
select throws_ok($$ update shopping.trip_items set quantity = '1' || repeat(' ', 30) || 'kg' where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23514', null, 'a quantity''s limit counts spaces too');
select lives_ok($$ update shopping.trip_items set quantity = '1 kg', note = 'The blue one',
                   checked_at = now(), checked_by = 'aaaaaaaa-0000-4000-8000-000000000052'
                   where id = '4a000000-0000-4000-8000-000000000051' $$,
  'an item gets a quantity, a note and a check');
select lives_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key, regular_item_id)
                   values ('11111111-0000-4000-8000-000000000051', (select trip_a from ids), 'Eggs', 'dairy', '3a000000-0000-4000-8000-000000000051') $$,
  'an item can come from one of the house''s regular items');
update shopping.trip_items set deleted_at = now() where name = 'Eggs' and house_id = '11111111-0000-4000-8000-000000000051';
select lives_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key)
                   values ('11111111-0000-4000-8000-000000000051', (select trip_a from ids), 'eggs', 'dairy') $$,
  'a removed item''s name can be added again');

select throws_ok($$ update shopping.trips set going_by = 'aaaaaaaa-0000-4000-8000-000000000051', going_since = now(),
                    finished_at = now(), finished_by = 'aaaaaaaa-0000-4000-8000-000000000051',
                    store_id = gen_random_uuid(), must_amount = 0, not_must_amount = 0 where id = (select trip_a from ids) $$,
  '23514', null, 'a trip can''t be finished with someone still going shopping');

-- ---- A finished trip can't change (the database part of AC-2.9) -----------------------

update shopping.trips set finished_at = now(), finished_by = 'aaaaaaaa-0000-4000-8000-000000000051',
  store_id = gen_random_uuid(), category_id = gen_random_uuid(), must_amount = 41230, not_must_amount = 5890
where id = (select trip_a from ids);

select throws_ok($$ update shopping.trips set must_amount = 1 where id = (select trip_a from ids) $$,
  '23514', null, 'a finished trip''s amounts can''t change');
select throws_ok($$ update shopping.trips set finished_at = now(), finished_by = 'aaaaaaaa-0000-4000-8000-000000000052'
                    where id = (select trip_a from ids) $$,
  '23514', null, 'a finished trip can''t be finished again');
select throws_ok($$ update shopping.trips set going_by = 'aaaaaaaa-0000-4000-8000-000000000051', going_since = now()
                    where id = (select trip_a from ids) $$,
  '23514', null, 'nobody can be going shopping on a finished trip');
select throws_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key)
                    values ('11111111-0000-4000-8000-000000000051', (select trip_a from ids), 'Late', 'other') $$,
  '23514', null, 'nothing can be added to a finished trip');
select throws_ok($$ update shopping.trip_items set checked_at = null, checked_by = null
                    where id = '4a000000-0000-4000-8000-000000000051' $$,
  '23514', null, 'a finished trip''s items can''t change');
select lives_ok($$ insert into shopping.trips (house_id, list_id) values ('11111111-0000-4000-8000-000000000051', (select list_a from ids)) $$,
  'after finishing, the list gets its next current list');
select lives_ok($$ update shopping.trips set deleted_at = now() where id = (select trip_a from ids) $$,
  'a finished trip can still be soft-deleted (with its list)');
select lives_ok($$ update shopping.trips set deleted_at = null where id = (select trip_a from ids) $$,
  'and restored');

-- ---- Audit (AC-8.3) -----------------------------------------------------------------

select ok(exists (select 1 from platform.audit_log
                  where table_name = 'shopping.trips' and row_id = (select trip_a from ids) and action = 'update'
                    and before ->> 'finished_at' is null and after ->> 'must_amount' = '41230'),
  '005 AC-8.3 a shopping change is in the audit log with before and after');

-- ---- Only the house's members (AC-8.1) ------------------------------------------------

-- As Adult A.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000051", "email": "shop-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from shopping.lists where house_id = '22222222-0000-4000-8000-000000000052'), 0,
  '005 AC-8.1 a member of House A sees none of House B''s lists');
select is((select count(*)::int from shopping.trip_items where house_id = '22222222-0000-4000-8000-000000000052'), 0,
  '005 AC-8.1 a member of House A sees none of House B''s items');
select results_eq(
  $$ with u as (update shopping.trip_items set note = 'Mine' where id = '4b000000-0000-4000-8000-000000000051' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  '005 AC-8.1 a member of House A changes nothing of House B''s');
select throws_ok($$ insert into shopping.lists (house_id, kind) values ('22222222-0000-4000-8000-000000000052', 'quick') $$,
  '42501', null, '005 AC-8.1 a member of House A can''t add to House B''s shopping');
select throws_ok($$ select shopping.add_main_list('22222222-0000-4000-8000-000000000052', null) $$,
  '42501', null, '005 AC-8.1 a member can''t start another house''s Supermarket list');
select lives_ok($$ insert into shopping.trip_items (house_id, trip_id, name, group_key)
                   values ('11111111-0000-4000-8000-000000000051',
                     (select id from shopping.trips where list_id = (select list_a from ids) and finished_at is null), 'Bread', 'bakery') $$,
  'an adult adds an item to their own house''s list');
select is((select created_by from shopping.trip_items where name = 'Bread' and house_id = '11111111-0000-4000-8000-000000000051'),
  'aaaaaaaa-0000-4000-8000-000000000052'::uuid,
  '005 AC-8.3 a shopping change records who made it');
select throws_ok($$ insert into identity.setup_steps (house_id, step)
                    values ('11111111-0000-4000-8000-000000000051', 'shopping') $$,
  '42501', null, 'only admins finish the shopping setup step');

-- As Admin A.
reset role;
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000051", "email": "shop-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into identity.setup_steps (house_id, step)
                   values ('11111111-0000-4000-8000-000000000051', 'shopping') $$,
  'an admin finishes the shopping setup step (house-wide)');

-- As a newcomer, then as a removed member of House A.
reset role;
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-000000000051", "email": "shop-newcomer@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from shopping.lists), 0,
  '005 AC-8.1 a newcomer sees no shopping lists at all');
reset role;
select set_config('request.jwt.claims',
  '{"sub": "e0000000-0000-4000-8000-000000000051", "email": "shop-removed@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from shopping.trip_items where house_id = '11111111-0000-4000-8000-000000000051'), 0,
  '005 AC-8.1 a removed member sees none of the house''s items');
reset role;

-- ---- The migration's step for existing houses (AC-3.7) --------------------------------

-- Migration 0014 ran this over every house that existed, as the migration
-- role. Running it again over every house now (in this rolled-back test)
-- gives each house its Supermarket list and leaves the ones that had one alone.
select shopping.add_main_list(h.id, (
  select c.id from finance.categories c
  where c.house_id = h.id and c.default_key = 'supermarket' and c.deleted_at is null
))
from identity.houses h;
select is_empty(
  $$ select h.id from identity.houses h
     where (select count(*) from shopping.lists l where l.house_id = h.id and l.is_main) <> 1
        or not exists (select 1 from shopping.trips t join shopping.lists l on l.id = t.list_id
                       where l.house_id = h.id and l.is_main and t.finished_at is null and t.deleted_at is null) $$,
  'add_main_list over every house leaves each with exactly one Supermarket list and a current trip (the migration''s step itself was checked by hand: tasks.md, T002 "As built")');

-- ---- Live updates (AC-8.2; migration 0016) -------------------------------------------

select has_trigger('shopping', 'trips', 'announce_change', 'a change to a trip is announced');
select has_trigger('shopping', 'trip_items', 'announce_change', 'a change to an item is announced');
select ok(exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages'
                  and policyname = 'shopping_members_receive' and cmd = 'SELECT' and roles = '{authenticated}'),
  '005 AC-8.2 signed-in users may receive a house''s announcements, under a policy');
select is_empty(
  $$ select policyname from pg_policies where schemaname = 'realtime' and tablename = 'messages'
     and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') $$,
  '005 AC-8.2 nobody may send on Realtime from a phone: there is no insert policy');

-- The announcement: on the house's topic, only the list and the trip.
create temp table announced on commit drop as
with added as (
  insert into shopping.trip_items (house_id, trip_id, name, group_key)
  select '11111111-0000-4000-8000-000000000051', t.id, 'Announced', 'other'
  from shopping.trips t join shopping.lists l on l.id = t.list_id
  where l.house_id = '11111111-0000-4000-8000-000000000051' and l.is_main and t.finished_at is null
  returning trip_id
)
select a.trip_id, t.list_id from added a join shopping.trips t on t.id = a.trip_id;
select results_eq(
  $$ select m.event, m.private, (select array_agg(k order by k) from jsonb_object_keys(m.payload) k),
            m.payload ->> 'list_id'
     from realtime.messages m
     where m.topic = 'shopping:11111111-0000-4000-8000-000000000051'
       and m.payload ->> 'trip_id' = (select trip_id::text from announced)
     limit 1 $$,
  $$ select 'changed'::text, true, array['id', 'list_id', 'trip_id'], list_id::text from announced $$,
  '005 AC-8.2 an item added is announced privately on its house''s topic, with only its list and trip ids (and Realtime''s own message id)');

-- Who may receive: members of that house only.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000051", "email": "shop-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select ok(shopping.may_receive('shopping:11111111-0000-4000-8000-000000000051'),
  '005 AC-8.2 a member of House A may receive House A''s announcements');
select ok(not shopping.may_receive('shopping:22222222-0000-4000-8000-000000000052'),
  '005 AC-8.2 a member of House A may not receive House B''s');
select ok(not shopping.may_receive('shopping:not-a-house') and not shopping.may_receive('money:11111111-0000-4000-8000-000000000051'),
  '005 AC-8.2 a malformed or other topic is refused, not an error');
reset role;
select set_config('request.jwt.claims',
  '{"sub": "e0000000-0000-4000-8000-000000000051", "email": "shop-removed@example.com", "role": "authenticated"}', true);
set local role authenticated;
select ok(not shopping.may_receive('shopping:11111111-0000-4000-8000-000000000051'),
  '005 AC-8.2 a removed member may not receive the house''s announcements');
reset role;
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-000000000051", "email": "shop-newcomer@example.com", "role": "authenticated"}', true);
set local role authenticated;
select ok(not shopping.may_receive('shopping:11111111-0000-4000-8000-000000000051'),
  '005 AC-8.2 a newcomer without a house may not receive them');
reset role;

-- ---- The release switch (FR-019) --------------------------------------------------------

select is((select enabled_in_production from platform.release_switches where feature = 'shopping'), false,
  'the shopping switch exists and starts off');

select * from finish();
rollback;
