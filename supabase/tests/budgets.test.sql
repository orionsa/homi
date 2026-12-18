-- Spec 009, T001: the budgets tables' rules (specs/009-finance-dashboard/
-- data-model.md; research R1, R2, R11). Rows are this test's own, so it
-- passes with or without the seed data.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000091', 'budget-admin-a@example.com'),
  ('d0000000-0000-4000-8000-000000000091', 'budget-admin-b@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000091', 'Budget House A'),
  ('22222222-0000-4000-8000-000000000092', 'Budget House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000091', '11111111-0000-4000-8000-000000000091',
   'a0000000-0000-4000-8000-000000000091', 'Admin A', 1, 'admin'),
  ('bbbbbbbb-0000-4000-8000-000000000091', '22222222-0000-4000-8000-000000000092',
   'd0000000-0000-4000-8000-000000000091', 'Admin B', 2, 'admin');

insert into finance.categories (id, house_id, name, emoji, color, sort_order) values
  ('ca000000-0000-4000-8000-000000000091', '11111111-0000-4000-8000-000000000091', 'Pets', '🐶', 1, 15),
  ('cb000000-0000-4000-8000-000000000091', '22222222-0000-4000-8000-000000000092', 'Pets', '🐶', 1, 15);

-- ---- Budgets: field rules (data-model.md, finance.budgets) -------------------------

select throws_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-15', 80000) $$,
  '23514', null, 'a budget starts on the first day of a month');
select throws_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-01', 0) $$,
  '23514', null, 'a budget of ₪0 is refused');
select throws_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-01', 1000000000) $$,
  '23514', null, 'a budget is at most the largest amount a person can type');
select lives_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                   values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                           '2027-03-01', 80000) $$,
  'a budget of ₪800 from March is accepted');
select lives_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                   values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                           '2027-05-01', null) $$,
  'an empty amount ("no budget from this month on") is accepted');

-- budgets_once: one live row per category and month.
select throws_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-01', 90000) $$,
  '23505', null, 'a category has one budget row per month');
update finance.budgets set deleted_at = now()
where category_id = 'ca000000-0000-4000-8000-000000000091' and starts_on = '2027-03-01';
select lives_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                   values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                           '2027-03-01', 90000) $$,
  'a soft-deleted budget row frees its month');

-- Composite key: a budget can't name another house's category.
select throws_ok($$ insert into finance.budgets (house_id, category_id, starts_on, amount)
                    values ('11111111-0000-4000-8000-000000000091', 'cb000000-0000-4000-8000-000000000091',
                            '2027-03-01', 80000) $$,
  '23503', null, 'a budget can''t be for another house''s category');

-- ---- Budget alerts sent: field rules (data-model.md, finance.budget_alerts_sent) ---

select throws_ok($$ insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-01', 90) $$,
  '23514', null, 'an alert''s threshold is 80 or 100');
select throws_ok($$ insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-15', 80) $$,
  '23514', null, 'an alert''s month is stored as its first day');
select lives_ok($$ insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
                   values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                           '2027-03-01', 80) $$,
  'an 80% alert for March is recorded');
select throws_ok($$ insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
                    values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                            '2027-03-01', 80) $$,
  '23505', null, 'a category''s threshold is recorded once a month');
select lives_ok($$ insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
                   values ('11111111-0000-4000-8000-000000000091', 'ca000000-0000-4000-8000-000000000091',
                           '2027-03-01', 100) $$,
  'the 100% alert of the same month is recorded apart');
select throws_ok($$ insert into finance.budget_alerts_sent (house_id, category_id, month, threshold)
                    values ('11111111-0000-4000-8000-000000000091', 'cb000000-0000-4000-8000-000000000091',
                            '2027-03-01', 80) $$,
  '23503', null, 'an alert can''t be for another house''s category');

-- ---- History and no hard delete (AC-8.3) ---------------------------------------------

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000091", "email": "budget-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

update finance.budgets set amount = 100000
where category_id = 'ca000000-0000-4000-8000-000000000091' and starts_on = '2027-03-01' and deleted_at is null;
reset role;

select results_eq(
  $$ select a.action, a.actor_member_id, (a.before ->> 'amount')::bigint, (a.after ->> 'amount')::bigint
     from platform.audit_log a
     join finance.budgets b on b.id = a.row_id
     where a.table_name = 'finance.budgets' and a.house_id = '11111111-0000-4000-8000-000000000091'
       and a.action = 'update' and b.deleted_at is null and b.starts_on = '2027-03-01' $$,
  $$ values ('update'::text, 'aaaaaaaa-0000-4000-8000-000000000091'::uuid, 90000::bigint, 100000::bigint) $$,
  '009 AC-8.3 a budget change is in the house''s audit log with who made it');
select is((select updated_by from finance.budgets
           where category_id = 'ca000000-0000-4000-8000-000000000091'
             and starts_on = '2027-03-01' and deleted_at is null),
  'aaaaaaaa-0000-4000-8000-000000000091'::uuid,
  '009 AC-8.3 a budget row records who changed it last');

set local role authenticated;
select throws_ok($$ delete from finance.budgets where house_id = '11111111-0000-4000-8000-000000000091' $$,
  '42501', null, '009 AC-8.3 a budget can''t be hard-deleted');
select throws_ok($$ delete from finance.budget_alerts_sent where house_id = '11111111-0000-4000-8000-000000000091' $$,
  '42501', null, '009 AC-8.3 an alert record can''t be hard-deleted');
reset role;

-- ---- The release switch (R11) --------------------------------------------------------

select is((select enabled_in_production from platform.release_switches where feature = 'dashboard'), false,
  'the dashboard switch exists and starts off');

select * from finish();
rollback;
