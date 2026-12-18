-- Spec 001, T013: the platform data rules (AC-5.2, AC-5.3; data-model.md
-- "platform"). Uses a throwaway household table created inside this
-- transaction, so it doesn't depend on any real table.
--
-- The real member lookups read the identity tables (0002_identity.sql). Here
-- they're replaced, inside this rolled-back transaction only, by versions that
-- read test settings, so each step can say "act as this member of that house".
-- identity.test.sql (T014) and the integration tests (T017) cover the real ones.
begin;
select plan(35);

create table public.platform_fixture (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid
);

create or replace function platform.current_member_id() returns uuid
language sql stable as $$ select nullif(current_setting('test.member', true), '')::uuid $$;
create or replace function platform.is_member_of(house uuid) returns boolean
language sql stable as $$ select house = nullif(current_setting('test.house', true), '')::uuid $$;
create or replace function platform.house_is_deleted(house uuid) returns boolean
language sql stable as $$ select house::text = current_setting('test.deleted_house', true) $$;

select platform.enable_household_table('public.platform_fixture');

-- ---- What enable_household_table set up -----------------------------------

select ok(
  (select relrowsecurity from pg_class where oid = 'public.platform_fixture'::regclass),
  'row-level security is on');
select policies_are('public', 'platform_fixture',
  array['household_select', 'household_insert', 'household_update'],
  'select, insert and update policies, and no delete policy');
select triggers_are('public', 'platform_fixture',
  array['stamp_audit_columns', 'block_hard_delete', 'block_truncate', 'write_audit_log'],
  'the audit, delete-blocking and audit-log triggers are attached');
select ok(not has_table_privilege('authenticated', 'public.platform_fixture', 'delete'),
  'the app role has no delete permission');
select ok(not has_table_privilege('anon', 'public.platform_fixture', 'select'),
  'signed-out visitors have no access');
select ok(not has_function_privilege('authenticated', 'platform.enable_household_table(regclass)', 'execute'),
  'the app role can''t call enable_household_table');

-- ---- Writing as a member ---------------------------------------------------

-- Two houses and three members (just ids; no identity tables needed here).
select set_config('test.house_a', 'aaaaaaaa-0000-4000-8000-000000000001', true);
select set_config('test.house_b', 'bbbbbbbb-0000-4000-8000-000000000002', true);
select set_config('test.member', '11111111-0000-4000-8000-000000000001', true);
select set_config('test.house', current_setting('test.house_a'), true);

set local role authenticated;

insert into public.platform_fixture (id, house_id, name, created_by, updated_by, created_at)
values ('f0000000-0000-4000-8000-000000000001', current_setting('test.house_a')::uuid, 'Buy milk',
        '99999999-0000-4000-8000-000000000009', '99999999-0000-4000-8000-000000000009', '2000-01-01');

select results_eq(
  $$ select created_by, updated_by, created_at > now() - interval '1 minute'
     from public.platform_fixture $$,
  $$ values ('11111111-0000-4000-8000-000000000001'::uuid, '11111111-0000-4000-8000-000000000001'::uuid, true) $$,
  'client-supplied created_by, updated_by and created_at are ignored on insert');

select set_config('test.member', '22222222-0000-4000-8000-000000000002', true);
update public.platform_fixture
set name = 'Buy oat milk', created_by = '99999999-0000-4000-8000-000000000009',
    updated_by = '99999999-0000-4000-8000-000000000009';

select results_eq(
  $$ select name, created_by, updated_by from public.platform_fixture $$,
  $$ values ('Buy oat milk', '11111111-0000-4000-8000-000000000001'::uuid, '22222222-0000-4000-8000-000000000002'::uuid) $$,
  'on update, created_by stays and updated_by is the member who changed it');

-- ---- House isolation (the policies) ----------------------------------------

select throws_ok(
  $$ insert into public.platform_fixture (house_id, name) values (current_setting('test.house_b')::uuid, 'x') $$,
  '42501', null,
  'a member can''t add a row to another house');

select set_config('test.house', current_setting('test.house_b'), true);
select is((select count(*)::int from public.platform_fixture), 0,
  'a member of another house sees nothing');
update public.platform_fixture set name = 'hacked';
select set_config('test.house', current_setting('test.house_a'), true);
select is((select name from public.platform_fixture), 'Buy oat milk',
  'a member of another house can''t change the row');

-- ---- AC-5.2 soft delete ----------------------------------------------------

select throws_ok(
  $$ delete from public.platform_fixture $$,
  '42501', null,
  'AC-5.2 delete is blocked and soft delete keeps the row: the app role can''t delete');

reset role;
select throws_ok(
  $$ delete from public.platform_fixture $$,
  '42501', 'Rows in public.platform_fixture are never deleted. Set deleted_at instead (soft delete).',
  'AC-5.2 delete is blocked and soft delete keeps the row: not even the database owner can delete');
select throws_ok(
  $$ truncate public.platform_fixture $$,
  '42501', null,
  'AC-5.2 delete is blocked and soft delete keeps the row: truncate is blocked too');
-- Spec 008 (T016): only erasing a person's account passes the block, and it
-- needs the delete privilege, which no app role has.
set local role authenticated;
select set_config('platform.erasing', 'on', true);
select throws_ok(
  $$ delete from public.platform_fixture $$,
  '42501', null,
  '008 AC-6.2 the erasing setting doesn''t let the app role delete anything');
reset role;
select throws_ok(
  $$ truncate public.platform_fixture $$,
  '42501', null,
  '008 AC-6.2 the erasing setting never lets a truncate through');
select set_config('platform.erasing', '', true);
set local role authenticated;

select set_config('test.member', '33333333-0000-4000-8000-000000000003', true);
update public.platform_fixture set deleted_at = now(), deleted_by = '99999999-0000-4000-8000-000000000009';

select results_eq(
  $$ select name, deleted_at is not null, deleted_by from public.platform_fixture $$,
  $$ values ('Buy oat milk', true, '33333333-0000-4000-8000-000000000003'::uuid) $$,
  'AC-5.2 delete is blocked and soft delete keeps the row: the row is kept, marked deleted by the member');

-- ---- Restore -----------------------------------------------------------------

select set_config('test.deleted_house', current_setting('test.house_a'), true);
select throws_ok(
  $$ update public.platform_fixture set deleted_at = null $$,
  '23514', 'This can''t be restored while its house is deleted. Restore the house first.',
  'restore is refused while the house is deleted');
select set_config('test.deleted_house', '', true);

update public.platform_fixture set deleted_at = null;
select results_eq(
  $$ select name, deleted_at, deleted_by from public.platform_fixture $$,
  $$ values ('Buy oat milk', null::timestamptz, null::uuid) $$,
  'restore brings the row back and clears deleted_by');

-- An update that changes nothing isn't logged.
update public.platform_fixture set name = name;

-- ---- AC-5.3 audit log --------------------------------------------------------

reset role;

select results_eq(
  $$ select action, actor_member_id::text from platform.audit_log
     where table_name = 'public.platform_fixture' order by id $$,
  $$ values ('insert', '11111111-0000-4000-8000-000000000001'),
            ('update', '22222222-0000-4000-8000-000000000002'),
            ('soft_delete', '33333333-0000-4000-8000-000000000003'),
            ('restore', '33333333-0000-4000-8000-000000000003') $$,
  'AC-5.3 audit entry records action, before/after, actor, time: one entry per action, with the actor');

select results_eq(
  $$ select house_id::text, row_id::text, at is not null from platform.audit_log
     where table_name = 'public.platform_fixture' order by id limit 1 $$,
  $$ values (current_setting('test.house_a'), 'f0000000-0000-4000-8000-000000000001', true) $$,
  'AC-5.3 audit entry records action, before/after, actor, time: house, row and time');

select is(
  (select after ->> 'name' from platform.audit_log where table_name = 'public.platform_fixture' and action = 'insert'),
  'Buy milk',
  'AC-5.3 audit entry records action, before/after, actor, time: an insert records the new values');
select is(
  (select before is null from platform.audit_log where table_name = 'public.platform_fixture' and action = 'insert'),
  true,
  'AC-5.3 audit entry records action, before/after, actor, time: an insert has no before');

select results_eq(
  $$ select before, after from platform.audit_log
     where table_name = 'public.platform_fixture' and action = 'update' $$,
  $$ values ('{"name": "Buy milk"}'::jsonb, '{"name": "Buy oat milk"}'::jsonb) $$,
  'AC-5.3 audit entry records action, before/after, actor, time: an update records only the changed columns');

select ok(
  (select before -> 'deleted_at' = 'null'::jsonb and after ->> 'deleted_at' is not null
          and after ->> 'deleted_by' = '33333333-0000-4000-8000-000000000003'
   from platform.audit_log where table_name = 'public.platform_fixture' and action = 'soft_delete'),
  'AC-5.3 audit entry records action, before/after, actor, time: a soft delete records deleted_at before and after');
select ok(
  (select before ->> 'deleted_at' is not null and after -> 'deleted_at' = 'null'::jsonb
   from platform.audit_log where table_name = 'public.platform_fixture' and action = 'restore'),
  'AC-5.3 audit entry records action, before/after, actor, time: a restore records deleted_at before and after');

select throws_ok(
  $$ update platform.audit_log set action = 'update' $$,
  '42501', null, 'the audit log can''t be changed, even by the database owner');
select throws_ok(
  $$ delete from platform.audit_log $$,
  '42501', null, 'the audit log can''t be emptied, even by the database owner');

set local role authenticated;
select is(
  (select count(*)::int from platform.audit_log where table_name = 'public.platform_fixture'), 4,
  'members can read their own house''s audit entries');
select set_config('test.house', current_setting('test.house_b'), true);
select is(
  (select count(*)::int from platform.audit_log where table_name = 'public.platform_fixture'), 0,
  'members can''t read another house''s audit entries');

-- ---- Release switches and job runs ---------------------------------------------

reset role;
insert into platform.release_switches (feature) values ('platform-test');
set local role authenticated;
select is((select enabled_in_production from platform.release_switches where feature = 'platform-test'), false,
  'signed-in users can read release switches, off by default');
select throws_ok(
  $$ update platform.release_switches set enabled_in_production = true $$,
  '42501', null, 'the app role can''t change release switches');

select throws_ok(
  $$ select * from platform.job_runs $$,
  '42501', null, 'the app role can''t read job runs');
reset role;
set local role service_role;
insert into platform.job_runs (job, last_status) values ('platform-test', 'ok');
select is((select last_status from platform.job_runs where job = 'platform-test'), 'ok',
  'the service role (jobs) records job runs');
select throws_ok(
  $$ update platform.release_switches set enabled_in_production = true $$,
  '42501', null, 'even the service role can''t change release switches (dashboard only)');

reset role;
select * from finish();
rollback;
