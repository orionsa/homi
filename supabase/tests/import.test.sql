-- Spec 015, T003: the import tables' rules (specs/015-sheets-import/
-- data-model.md; research R6, R8, R9). Rows are this test's own, so it passes
-- with or without the seed data.
begin;
select plan(51);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000151', 'import-admin-a@example.com'),
  ('d0000000-0000-4000-8000-000000000151', 'import-admin-b@example.com'),
  ('e0000000-0000-4000-8000-000000000151', 'import-nohouse@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000151', 'Import House A'),
  ('22222222-0000-4000-8000-000000000152', 'Import House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000151', '11111111-0000-4000-8000-000000000151',
   'a0000000-0000-4000-8000-000000000151', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000153', '11111111-0000-4000-8000-000000000151',
   null, 'Kid A', 3, 'kid'),
  ('bbbbbbbb-0000-4000-8000-000000000151', '22222222-0000-4000-8000-000000000152',
   'd0000000-0000-4000-8000-000000000151', 'Admin B', 2, 'admin');
insert into finance.categories (id, house_id, name, emoji, color, sort_order) values
  ('ca000000-0000-4000-8000-000000000151', '11111111-0000-4000-8000-000000000151', 'Pets', '🐶', 1, 15),
  ('cb000000-0000-4000-8000-000000000151', '22222222-0000-4000-8000-000000000152', 'Pets', '🐶', 1, 15);

-- Adds an import to a house, with one field changed when asked to.
create function pg_temp.add_import(
  house uuid default '11111111-0000-4000-8000-000000000151',
  file text default 'made-up-file-for-the-test',
  name text default 'Old money 2026',
  of_month date default '2026-01-01',
  expenses integer default 41,
  incomes integer default 2,
  new_id uuid default gen_random_uuid()
) returns void language sql as $$
  insert into finance.imports (id, house_id, google_file_id, spreadsheet_name, month, expense_count, income_count)
  values (new_id, house, file, name, of_month, expenses, incomes);
$$;
create function pg_temp.add_layout(titles text, kind text default 'expenses', columns jsonb default '{"amount": 1}')
returns void language sql as $$
  insert into finance.import_layouts (house_id, titles, kind, columns)
  values ('11111111-0000-4000-8000-000000000151', titles, kind, columns);
$$;
create function pg_temp.add_match(
  kind text, old_name text, skip boolean default false, category uuid default null,
  must boolean default null, member uuid default null
) returns void language sql as $$
  insert into finance.import_matches (house_id, kind, old_name, skip, category_id, is_must, member_id)
  values ('11111111-0000-4000-8000-000000000151', kind, old_name, skip, category, must, member);
$$;

-- ---- finance.imports: field rules ----------------------------------------------------

select lives_ok($$ select pg_temp.add_import(new_id => '1a000000-0000-4000-8000-000000000151') $$,
  'an import of 41 expenses and 2 incomes is recorded');
select lives_ok($$ select pg_temp.add_import() $$, 'the same month can be imported again');
select throws_ok($$ select pg_temp.add_import(new_id => '1a000000-0000-4000-8000-000000000151') $$,
  '23505', null, 'the same import can''t be recorded twice');
select throws_ok($$ select pg_temp.add_import(file => 'too-short') $$,
  '23514', null, 'the file id has Google''s shape');
select throws_ok($$ select pg_temp.add_import(file => 'https://docs.google.com/spreadsheets/x') $$,
  '23514', null, 'an address isn''t a file id');
select throws_ok($$ select pg_temp.add_import(name => '') $$, '23514', null, 'the spreadsheet has a name');
select lives_ok($$ select pg_temp.add_import(name => repeat('א', 200)) $$, 'of up to 200 characters');
select throws_ok($$ select pg_temp.add_import(name => repeat('א', 201)) $$, '23514', null, 'and no more');
select throws_ok($$ select pg_temp.add_import(of_month => '2026-01-15') $$,
  '23514', null, 'the month is stored as its first day');
select throws_ok($$ select pg_temp.add_import(expenses => -1) $$, '23514', null, 'no negative number of expenses');
select throws_ok($$ select pg_temp.add_import(incomes => -1) $$, '23514', null, 'nor of incomes');
select throws_ok($$ select pg_temp.add_import(expenses => 0, incomes => 0) $$,
  '23514', null, 'an import has at least one row');
select lives_ok($$ select pg_temp.add_import(expenses => 998, incomes => 2) $$, 'and up to 1,000');
select throws_ok($$ select pg_temp.add_import(expenses => 999, incomes => 2) $$, '23514', null, 'but not 1,001');

-- ---- finance.import_layouts: field rules ----------------------------------------------

select lives_ok($$ select pg_temp.add_layout('date|category|amount') $$, 'a table''s columns are remembered');
select throws_ok($$ select pg_temp.add_layout('date|category|amount', 'skip') $$,
  '23505', null, 'once for the same titles');
update finance.import_layouts set deleted_at = now() where titles = 'date|category|amount';
select lives_ok($$ select pg_temp.add_layout('date|category|amount', 'skip') $$,
  'a soft-deleted one frees its titles');
select lives_ok($$ select pg_temp.add_layout('label|amount', 'income') $$, 'a table can be income');
select throws_ok($$ select pg_temp.add_layout('other', 'budget') $$, '23514', null, 'and nothing else');
select throws_ok($$ select pg_temp.add_layout('') $$, '23514', null, 'a table without titles isn''t remembered');
select throws_ok($$ select pg_temp.add_layout(repeat('a', 1001)) $$, '23514', null, 'titles have a limit');
select throws_ok($$ select pg_temp.add_layout('list', columns => '[1]') $$,
  '23514', null, 'the columns are named, not a list');

-- ---- finance.import_matches: only what fits the kind ------------------------------------

select lives_ok($$ select pg_temp.add_match('category', 'super', category => 'ca000000-0000-4000-8000-000000000151') $$,
  'an old name becomes a category');
select lives_ok($$ select pg_temp.add_match('category', '', skip => true) $$, '"No category" can be left out');
select throws_ok($$ select pg_temp.add_match('category', 'super', skip => true) $$,
  '23505', null, 'a name is remembered once for its kind');
select lives_ok($$ select pg_temp.add_match('income', 'super', skip => true) $$, 'and again for another kind');
select throws_ok($$ select pg_temp.add_match('category', 'a') $$, '23514', null, 'a category match names one, or skips');
select throws_ok($$ select pg_temp.add_match('category', 'b', true, 'ca000000-0000-4000-8000-000000000151') $$,
  '23514', null, 'and not both');
select throws_ok($$ select pg_temp.add_match('category', 'c', category => 'ca000000-0000-4000-8000-000000000151', must => true) $$,
  '23514', null, 'a category match doesn''t say must');
select lives_ok($$ select pg_temp.add_match('must', 'luxury', must => false) $$, 'a value means nice-to-have');
select throws_ok($$ select pg_temp.add_match('must', 'd') $$, '23514', null, 'a must match says which');
select throws_ok($$ select pg_temp.add_match('must', 'e', skip => true, must => true) $$, '23514', null, 'and can''t be skipped');
select lives_ok($$ select pg_temp.add_match('income', 'salary', member => 'aaaaaaaa-0000-4000-8000-000000000151') $$,
  'an income line is a member''s');
select lives_ok($$ select pg_temp.add_match('income', 'allowance') $$, 'or the household''s');
select throws_ok($$ select pg_temp.add_match('income', 'f', skip => true, member => 'aaaaaaaa-0000-4000-8000-000000000151') $$,
  '23514', null, 'a line that isn''t imported is nobody''s');
select throws_ok($$ select pg_temp.add_match('store', 'g', skip => true) $$, '23514', null, 'there are three kinds');
select throws_ok($$ select pg_temp.add_match('must', 'Luxury', must => false) $$, '23514', null, 'names are kept in lower case');
select throws_ok($$ select pg_temp.add_match('must', repeat('a', 201), must => false) $$, '23514', null, 'of up to 200 characters');
select throws_ok($$ select pg_temp.add_match('category', 'h', category => 'cb000000-0000-4000-8000-000000000151') $$,
  '23503', null, 'a name can''t become another house''s category');
select throws_ok($$ select pg_temp.add_match('income', 'i', member => 'bbbbbbbb-0000-4000-8000-000000000151') $$,
  '23503', null, 'nor another house''s member''s');

-- ---- The import's mark on expenses and income --------------------------------------------

select lives_ok($$
  with e as (insert into finance.expenses (house_id, amount, category_id, paid_on, paid_by, source, source_id)
    values ('11111111-0000-4000-8000-000000000151', 100, 'ca000000-0000-4000-8000-000000000151', '2026-01-03',
            'aaaaaaaa-0000-4000-8000-000000000151', 'import', '1a000000-0000-4000-8000-000000000151') returning id)
  insert into finance.expense_months (house_id, expense_id, month, amount)
  select '11111111-0000-4000-8000-000000000151', id, '2026-01-01', 100 from e $$,
  'an expense can come from an import');
select throws_ok($$ insert into finance.expenses (house_id, amount, category_id, paid_on, paid_by, source)
    values ('11111111-0000-4000-8000-000000000151', 100, 'ca000000-0000-4000-8000-000000000151', '2026-01-03',
            'aaaaaaaa-0000-4000-8000-000000000151', 'import') $$,
  '23514', null, 'and then says which');
select lives_ok($$ insert into finance.income_entries (house_id, source, month, received_on, amount, import_id)
    values ('11111111-0000-4000-8000-000000000151', 'one_off', '2026-01-01', '2026-01-01', 500000,
            '1a000000-0000-4000-8000-000000000151') $$, 'a one-off income can come from an import');
insert into finance.incomes (id, house_id, name, starts_month) values
  ('1c000000-0000-4000-8000-000000000151', '11111111-0000-4000-8000-000000000151', 'Salary', '2026-01-01');
select throws_ok($$ insert into finance.income_entries (house_id, source, income_id, month, received_on, amount, import_id)
    values ('11111111-0000-4000-8000-000000000151', 'recurring', '1c000000-0000-4000-8000-000000000151',
            '2026-01-01', '2026-01-01', 500000, '1a000000-0000-4000-8000-000000000151') $$,
  '23514', null, 'a recurring one can''t');
select pg_temp.add_import('22222222-0000-4000-8000-000000000152', new_id => '1b000000-0000-4000-8000-000000000151');
select throws_ok($$ insert into finance.income_entries (house_id, source, month, received_on, amount, import_id)
    values ('11111111-0000-4000-8000-000000000151', 'one_off', '2026-01-01', '2026-01-01', 500000,
            '1b000000-0000-4000-8000-000000000151') $$, '23503', null, 'nor can one from another house''s import');

-- ---- Who can read and write them (AC-7.1) ------------------------------------------------

create function pg_temp.sign_in(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.visible() returns integer language sql as $$
  select (select count(*) from finance.imports where house_id = '11111111-0000-4000-8000-000000000151')::int
    + (select count(*) from finance.import_layouts)::int + (select count(*) from finance.import_matches)::int;
$$;

select pg_temp.sign_in('d0000000-0000-4000-8000-000000000151');
set local role authenticated;
select is(pg_temp.visible(), 0, '015 AC-7.1 another house, a kid and a login without a house can''t read or write imports');
select throws_ok($$ select pg_temp.add_import() $$, '42501', null, '015 AC-7.1 another house can''t add one');
reset role;
select throws_ok($$ update identity.members set user_id = 'e0000000-0000-4000-8000-000000000151'
                    where id = 'aaaaaaaa-0000-4000-8000-000000000153' $$,
  '23514', null, '015 AC-7.1 a kid has no login to reach them with');
select pg_temp.sign_in('e0000000-0000-4000-8000-000000000151');
set local role authenticated;
select is(pg_temp.visible(), 0, '015 AC-7.1 a login without a house sees none');
reset role;

-- ---- Undoing is a soft delete, in the audit log ----------------------------------------------

select pg_temp.sign_in('a0000000-0000-4000-8000-000000000151');
set local role authenticated;
update finance.imports set deleted_at = now() where id = '1a000000-0000-4000-8000-000000000151';
select throws_ok($$ delete from finance.imports $$, '42501', null, 'an import can''t be deleted for good');
reset role;
select results_eq(
  $$ select action, actor_member_id from platform.audit_log
     where row_id = '1a000000-0000-4000-8000-000000000151' and action = 'soft_delete' $$,
  $$ values ('soft_delete'::text, 'aaaaaaaa-0000-4000-8000-000000000151'::uuid) $$,
  'undoing one is in the audit log, with who did it');

select * from finish();
rollback;
