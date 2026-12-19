-- Spec 003, T002: the finance schema's rules (specs/003-money/data-model.md;
-- research R3, R11, R12). Rows are this test's own, so it passes with or
-- without the seed data.
--
-- The commit-time check (finance.check_expense_months) normally runs when a
-- transaction commits. This test runs inside one transaction, so it makes the
-- check run at the end of each statement instead, and builds each expense
-- with its month rows in one statement.
begin;
select plan(89);

set constraints all immediate;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000031', 'fin-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000031', 'fin-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000031', 'fin-admin-b@example.com'),
  ('c0000000-0000-4000-8000-000000000031', 'fin-newcomer@example.com'),
  ('e0000000-0000-4000-8000-000000000031', 'fin-removed@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000031', 'Fin House A'),
  ('22222222-0000-4000-8000-000000000032', 'Fin House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031',
   'a0000000-0000-4000-8000-000000000031', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000032', '11111111-0000-4000-8000-000000000031',
   'b0000000-0000-4000-8000-000000000031', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-000000000033', '11111111-0000-4000-8000-000000000031',
   null, 'Kid A', 3, 'kid'),
  ('bbbbbbbb-0000-4000-8000-000000000031', '22222222-0000-4000-8000-000000000032',
   'd0000000-0000-4000-8000-000000000031', 'Admin B', 4, 'admin');
insert into identity.members (id, house_id, user_id, display_name, color, role, removed_at, removed_reason) values
  ('aaaaaaaa-0000-4000-8000-000000000034', '11111111-0000-4000-8000-000000000031',
   'e0000000-0000-4000-8000-000000000031', 'Removed A', 5, 'adult', now(), 'removed');

-- ---- The default categories (AC-7.1) ------------------------------------------

select finance.add_default_categories('11111111-0000-4000-8000-000000000031');
select finance.add_default_categories('22222222-0000-4000-8000-000000000032');

select results_eq(
  $$ select array_agg(default_key order by sort_order) from finance.categories
     where house_id = '11111111-0000-4000-8000-000000000031' $$,
  $$ values (array['housing', 'bills', 'supermarket', 'food_out', 'car', 'health',
     'kids_education', 'home_maintenance', 'clothes', 'leisure', 'subscriptions',
     'gifts_events', 'loans', 'other']) $$,
  '003 AC-7.1 add_default_categories adds the 14 defaults in order');
select finance.add_default_categories('11111111-0000-4000-8000-000000000031');
select is((select count(*)::int from finance.categories
           where house_id = '11111111-0000-4000-8000-000000000031'), 14,
  '003 AC-7.1 adding the defaults again adds nothing');
select is((select count(*)::int from finance.categories
           where house_id = '11111111-0000-4000-8000-000000000031'
             and (emoji = '' or color not between 1 and 24 or name is not null)), 0,
  '003 AC-7.1 each default has an emoji, a category colour and a translated (empty) name');

-- Fixture rows for each house: a category, store and tag of its own.
insert into finance.categories (id, house_id, name, emoji, color, sort_order) values
  ('ca000000-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031', 'Pets', '🐶', 15, 15),
  ('cb000000-0000-4000-8000-000000000031', '22222222-0000-4000-8000-000000000032', 'Pets', '🐶', 15, 15);
insert into finance.stores (id, house_id, name) values
  ('5a000000-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031', 'Shufersal'),
  ('5b000000-0000-4000-8000-000000000031', '22222222-0000-4000-8000-000000000032', 'Shufersal');
insert into finance.tags (id, house_id, name) values
  ('7a000000-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031', 'Greece 2026'),
  ('7b000000-0000-4000-8000-000000000031', '22222222-0000-4000-8000-000000000032', 'Greece 2026');

-- ---- Names (R11) -----------------------------------------------------------------

select throws_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', repeat('x', 31), '🐶', 1, 16) $$,
  '23514', null, 'a category name is at most 30 characters');
select throws_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', '  Dogs', '🐶', 1, 16) $$,
  '23514', null, 'a category name is stored trimmed');
select throws_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', 'Big  dogs', '🐶', 1, 16) $$,
  '23514', null, 'a category name has no double spaces inside');
select throws_ok($$ insert into finance.categories (house_id, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', '🐶', 1, 16) $$,
  '23514', null, 'a category has a default key or a name');
select throws_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', 'PETS', '🐶', 16, 16) $$,
  '23505', null, '003 AC-7.2 category names are unique in a house, ignoring case');
select throws_ok($$ insert into finance.categories (house_id, default_key, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', 'housing', '🏠', 16, 16) $$,
  '23505', null, 'each default category once per house');
update finance.categories set deleted_at = now() where id = 'ca000000-0000-4000-8000-000000000031';
select lives_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                   values ('11111111-0000-4000-8000-000000000031', 'pets', '🐱', 15, 16) $$,
  'a deleted category''s name can be used again');
update finance.categories set deleted_at = now()
  where house_id = '11111111-0000-4000-8000-000000000031' and name = 'pets';
update finance.categories set deleted_at = null where id = 'ca000000-0000-4000-8000-000000000031';
select throws_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', 'Toys', '🐶', 25, 16) $$,
  '23514', null, 'a category colour is one of the 24 category colours');
select throws_ok($$ insert into finance.categories (house_id, name, emoji, color, sort_order)
                    values ('11111111-0000-4000-8000-000000000031', 'Toys', '🐶', 15, 16) $$,
  '23505', null, 'decision 91 no two categories in a house share a colour');
select throws_ok($$ insert into finance.stores (house_id, name)
                    values ('11111111-0000-4000-8000-000000000031', 'SHUFERSAL') $$,
  '23505', null, '003 AC-7.6 store names are unique in a house, ignoring case');
select lives_ok($$ insert into finance.stores (house_id, name)
                   values ('22222222-0000-4000-8000-000000000032', 'Rami Levy') $$,
  'another house may use any store name');
select throws_ok($$ insert into finance.tags (house_id, name)
                    values ('11111111-0000-4000-8000-000000000031', 'greece 2026') $$,
  '23505', null, '003 AC-6.1 tag names are unique in a house, ignoring case');
select throws_ok($$ insert into finance.tags (house_id, name)
                    values ('11111111-0000-4000-8000-000000000031', repeat('x', 41)) $$,
  '23514', null, 'a tag name is at most 40 characters');

-- ---- Expenses and their months (R1, R3) ------------------------------------------

-- A helper for this test: an expense in house A with its month rows, in one
-- statement, so the check sees them together. One month (March 2027) unless
-- months are given.
create function pg_temp.expense_a(
  amount bigint,
  month_amounts bigint[],
  extra jsonb default '{}',
  months date[] default array['2027-03-01'::date]
)
returns uuid
language plpgsql
as $$
declare
  new_id uuid;
begin
  with e as (
    insert into finance.expenses (house_id, amount, category_id, paid_on, paid_by,
                                  payment_method, description, source, source_id, covers_from, covers_months)
    values ('11111111-0000-4000-8000-000000000031', amount, 'ca000000-0000-4000-8000-000000000031',
            '2027-03-10', coalesce((extra ->> 'paid_by')::uuid, 'aaaaaaaa-0000-4000-8000-000000000031'),
            extra ->> 'payment_method', extra ->> 'description', coalesce(extra ->> 'source', 'manual'),
            (extra ->> 'source_id')::uuid, (extra ->> 'covers_from')::date, (extra ->> 'covers_months')::smallint)
    returning id, house_id
  ), m as (
    insert into finance.expense_months (house_id, expense_id, month, amount)
    select e.house_id, e.id, p.month, p.amount
    from e, unnest(months, month_amounts) as p(month, amount)
  )
  select id into new_id from e;
  return new_id;
end;
$$;

select lives_ok($$ select pg_temp.expense_a(1250, array[1250]) $$,
  'an expense whose month adds up is saved');
select throws_ok($$ select pg_temp.expense_a(0, array[0]) $$,
  '23514', null, '003 AC-1.3 an amount must be more than ₪0');
select throws_ok($$ select pg_temp.expense_a(1000000000, array[1000000000]) $$,
  '23514', null, '003 AC-1.3 an amount is at most ₪9,999,999.99');
select lives_ok($$ select pg_temp.expense_a(999999999, array[999999999]) $$,
  '003 AC-1.3 ₪9,999,999.99 itself is accepted');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"payment_method": "bitcoin"}') $$,
  '23514', null, 'payment methods are credit card, cash, bank transfer or other');
select throws_ok($$ select pg_temp.expense_a(100, array[100], jsonb_build_object('description', repeat('x', 201))) $$,
  '23514', null, 'a description is at most 200 characters');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"source_id": "aaaaaaaa-0000-4000-8000-000000000031"}') $$,
  '23514', null, 'a manual expense has no source row');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"source": "recurring"}') $$,
  '23514', null, 'an expense from a bill names its source row');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"covers_from": "2027-03-15", "covers_months": 1}') $$,
  '23514', null, 'a covered month is stored as its first day');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"covers_from": "2027-03-01"}') $$,
  '23514', null, 'covered months come as a first month and a count, together');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"paid_by": "aaaaaaaa-0000-4000-8000-000000000099"}') $$,
  '23503', null, 'the payer is a member');

select throws_like($$ select pg_temp.expense_a(1000, array[999]) $$,
  '%HOMI_EXPENSE_MONTHS%add up to 999, not its amount 1000%',
  '003 AC-1.3 the database refuses an expense whose months don''t add up');
select throws_like($$ select pg_temp.expense_a(1000, array[600, 500], '{}', array['2027-03-01'::date, '2027-04-01']) $$,
  '%HOMI_EXPENSE_MONTHS%',
  'months adding up to more than the expense are refused too');
select throws_like($$ insert into finance.expenses (house_id, amount, category_id, paid_on, paid_by)
                      values ('11111111-0000-4000-8000-000000000031', 100,
                              'ca000000-0000-4000-8000-000000000031', '2027-03-10',
                              'aaaaaaaa-0000-4000-8000-000000000031') $$,
  '%HOMI_EXPENSE_MONTHS%',
  'an expense without month rows is refused');
select throws_ok($$ select pg_temp.expense_a(100, array[50, 50], '{}', array['2027-03-01'::date, '2027-03-01']) $$,
  '23505', null, 'an expense has one row per month');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{}', array['2027-03-02'::date]) $$,
  '23514', null, 'a month row is stored as the month''s first day');

-- A spread expense: ₪900.01 over January and February 2027.
create temporary table fixture (name text primary key, id uuid);
insert into fixture
select 'spread', pg_temp.expense_a(90001, array[45001, 45000],
  '{"covers_from": "2027-01-01", "covers_months": 2}', array['2027-01-01'::date, '2027-02-01']);
select is((select count(*)::int from finance.expense_months m join fixture f on f.id = m.expense_id), 2,
  'a spread expense has a row per month');

-- Refunds (R3): saved together with the months' shares.
create function pg_temp.refund(amount bigint, first_share bigint, second_share bigint)
returns void
language sql
as $$
  with r as (
    insert into finance.refunds (house_id, expense_id, amount, received_on)
    select '11111111-0000-4000-8000-000000000031', id, amount, '2027-05-01' from fixture where name = 'spread'
  )
  update finance.expense_months m
  set refunded = case when m.month = '2027-01-01' then first_share else second_share end
  from fixture f
  where f.name = 'spread' and m.expense_id = f.id;
$$;

select throws_like($$ select pg_temp.refund(3, 0, 0) $$,
  '%HOMI_EXPENSE_MONTHS%refunded%',
  '003 AC-5.3 a refund without its months'' shares is refused');
select throws_like($$ select pg_temp.refund(3, 1, 1) $$,
  '%HOMI_EXPENSE_MONTHS%refunded%',
  'shares that don''t add up to the refunds are refused');
select lives_ok($$ select pg_temp.refund(3, 2, 1) $$,
  '003 AC-5.3 a refund with shares that add up is saved');
select throws_ok($$ update finance.expense_months m set refunded = m.amount + 1
                    from fixture f where f.name = 'spread' and m.expense_id = f.id and m.month = '2027-02-01' $$,
  '23514', null, '003 AC-5.3 a month''s refunded share is never more than the month');
select throws_like($$
  with r as (
    insert into finance.refunds (house_id, expense_id, amount, received_on)
    select '11111111-0000-4000-8000-000000000031', id, 90000, '2027-05-02' from fixture where name = 'spread'
  )
  update finance.expense_months m set refunded = m.amount
  from fixture f where f.name = 'spread' and m.expense_id = f.id $$,
  '%HOMI_EXPENSE_MONTHS%more than its amount%',
  '003 AC-5.2 refunds can''t add up to more than the expense');
select throws_like($$
  with e as (update finance.expenses set amount = 2 where id = (select id from fixture where name = 'spread'))
  update finance.expense_months m set amount = case when m.month = '2027-01-01' then 2 else 0 end,
         refunded = case when m.month = '2027-01-01' then 2 else 0 end
  from fixture f where f.name = 'spread' and m.expense_id = f.id $$,
  '%HOMI_EXPENSE_MONTHS%more than its amount%',
  '003 AC-5.6 an expense can''t go below its refunds');
-- A deleted expense isn't checked; restoring it is.
insert into fixture select 'deleted', pg_temp.expense_a(100, array[100]);
update finance.expenses set deleted_at = now() where id = (select id from fixture where name = 'deleted');
select lives_ok($$ update finance.expense_months set amount = 50
                   where expense_id = (select id from fixture where name = 'deleted') $$,
  'a deleted expense''s months aren''t checked');
select throws_like($$ update finance.expenses set deleted_at = null
                      where id = (select id from fixture where name = 'deleted') $$,
  '%HOMI_EXPENSE_MONTHS%',
  'restoring an expense checks its months again');

-- ---- References stay inside the house (R12, AC-9.1) --------------------------

select throws_ok($$ with e as (
    insert into finance.expenses (house_id, amount, category_id, paid_on, paid_by)
    values ('11111111-0000-4000-8000-000000000031', 100, 'cb000000-0000-4000-8000-000000000031',
            '2027-03-10', 'aaaaaaaa-0000-4000-8000-000000000031') returning id, house_id)
  insert into finance.expense_months (house_id, expense_id, month, amount)
  select house_id, id, '2027-03-01', 100 from e $$,
  '23503', null, '003 AC-9.1 an expense can''t use another house''s category');
select throws_ok($$ select pg_temp.expense_a(100, array[100], '{"paid_by": "bbbbbbbb-0000-4000-8000-000000000031"}') $$,
  '23503', null, '003 AC-9.1 an expense can''t be paid by another house''s member');
select throws_ok($$ update finance.expenses set store_id = '5b000000-0000-4000-8000-000000000031'
                    where id = (select id from fixture where name = 'spread') $$,
  '23503', null, '003 AC-9.1 an expense can''t use another house''s store');
select throws_ok($$ insert into finance.expense_tags (house_id, expense_id, tag_id)
                    select '11111111-0000-4000-8000-000000000031', id, '7b000000-0000-4000-8000-000000000031'
                    from fixture where name = 'spread' $$,
  '23503', null, '003 AC-9.1 an expense can''t carry another house''s tag');
select throws_ok($$ insert into finance.expense_for_whom (house_id, expense_id, member_id)
                    select '11111111-0000-4000-8000-000000000031', id, 'bbbbbbbb-0000-4000-8000-000000000031'
                    from fixture where name = 'spread' $$,
  '23503', null, '003 AC-9.1 "for whom" can''t be another house''s member');
select lives_ok($$ insert into finance.expense_for_whom (house_id, expense_id, member_id)
                   select '11111111-0000-4000-8000-000000000031', id, 'aaaaaaaa-0000-4000-8000-000000000033'
                   from fixture where name = 'spread' $$,
  '"for whom" can be a kid of the house');
select throws_ok($$ insert into finance.refunds (house_id, expense_id, amount, received_on)
                    select '22222222-0000-4000-8000-000000000032', id, 1, '2027-05-01'
                    from fixture where name = 'spread' $$,
  '23503', null, '003 AC-9.1 a refund can''t belong to another house''s expense');

insert into finance.recurring_expenses (id, house_id, name, frequency, counting, is_fixed, first_due_on)
values ('b1000000-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031',
        'Mortgage', 'monthly', 'paid_month', true, '2027-01-10');
select throws_ok($$ insert into finance.recurring_expense_versions
                      (house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-01-01', 400000, 'ca000000-0000-4000-8000-000000000031', true,
                            'bbbbbbbb-0000-4000-8000-000000000031') $$,
  '23503', null, '003 AC-9.1 a bill can''t be paid by another house''s member');
select throws_ok($$ insert into finance.incomes (house_id, name, member_id, starts_month)
                    values ('11111111-0000-4000-8000-000000000031', 'Salary share',
                            'bbbbbbbb-0000-4000-8000-000000000031', '2027-01-01') $$,
  '23503', null, '003 AC-9.1 income can''t belong to another house''s member');

-- The other references, each pointing at House B's rows from House A.
insert into finance.recurring_expenses (id, house_id, name, frequency, counting, is_fixed, first_due_on)
values ('b2000000-0000-4000-8000-000000000032', '22222222-0000-4000-8000-000000000032',
        'B''s bill', 'monthly', 'paid_month', true, '2027-01-10');
insert into finance.incomes (id, house_id, name, starts_month)
values ('1d000000-0000-4000-8000-000000000032', '22222222-0000-4000-8000-000000000032', 'B''s income', '2027-01-01');
with e as (
  insert into finance.expenses (house_id, amount, category_id, paid_on, paid_by)
  values ('22222222-0000-4000-8000-000000000032', 700, 'cb000000-0000-4000-8000-000000000031',
          '2027-03-10', 'bbbbbbbb-0000-4000-8000-000000000031') returning id, house_id),
m as (insert into finance.expense_months (house_id, expense_id, month, amount)
      select house_id, id, '2027-03-01', 700 from e)
insert into fixture select 'b', id from e;

select throws_ok($$ insert into finance.expense_months (house_id, expense_id, month, amount)
                    select '11111111-0000-4000-8000-000000000031', id, '2027-04-01', 0 from fixture where name = 'b' $$,
  '23503', null, '003 AC-9.1 a month row can''t belong to another house''s expense');
select throws_ok($$ insert into finance.expense_for_whom (house_id, expense_id, member_id)
                    select '11111111-0000-4000-8000-000000000031', id, 'aaaaaaaa-0000-4000-8000-000000000033'
                    from fixture where name = 'b' $$,
  '23503', null, '003 AC-9.1 "for whom" can''t be on another house''s expense');
select throws_ok($$ insert into finance.expense_tags (house_id, expense_id, tag_id)
                    select '11111111-0000-4000-8000-000000000031', id, '7a000000-0000-4000-8000-000000000031'
                    from fixture where name = 'b' $$,
  '23503', null, '003 AC-9.1 a tag can''t be put on another house''s expense');
select throws_ok($$ insert into finance.recurring_expense_versions
                      (house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id)
                    values ('11111111-0000-4000-8000-000000000031', 'b2000000-0000-4000-8000-000000000032',
                            '2027-01-01', 1000, 'ca000000-0000-4000-8000-000000000031', true,
                            'aaaaaaaa-0000-4000-8000-000000000031') $$,
  '23503', null, '003 AC-9.1 a bill version can''t belong to another house''s bill');
select throws_ok($$ insert into finance.recurring_expense_versions
                      (house_id, recurring_expense_id, effective_from, amount, category_id, is_must, payer_id)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-01-01', 1000, 'cb000000-0000-4000-8000-000000000031', true,
                            'aaaaaaaa-0000-4000-8000-000000000031') $$,
  '23503', null, '003 AC-9.1 a bill can''t use another house''s category');
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status)
                    values ('11111111-0000-4000-8000-000000000031', 'b2000000-0000-4000-8000-000000000032',
                            '2027-05-01', 'expected') $$,
  '23503', null, '003 AC-9.1 a bill period can''t belong to another house''s bill');
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status, expense_id)
                    select '11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                           '2027-05-01', 'confirmed', id from fixture where name = 'b' $$,
  '23503', null, '003 AC-9.1 a bill period can''t be paid by another house''s expense');
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status, category_id)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-05-01', 'expected', 'cb000000-0000-4000-8000-000000000031') $$,
  '23503', null, '003 AC-9.1 a bill period can''t use another house''s category');
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status, payer_id)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-05-01', 'expected', 'bbbbbbbb-0000-4000-8000-000000000031') $$,
  '23503', null, '003 AC-9.1 a bill period can''t be paid by another house''s member');
select throws_ok($$ insert into finance.income_versions (house_id, income_id, effective_month, amount)
                    values ('11111111-0000-4000-8000-000000000031', '1d000000-0000-4000-8000-000000000032',
                            '2027-01-01', 1000) $$,
  '23503', null, '003 AC-9.1 an income version can''t belong to another house''s income');
select throws_ok($$ insert into finance.income_entries (house_id, source, income_id, month, received_on, amount)
                    values ('11111111-0000-4000-8000-000000000031', 'recurring', '1d000000-0000-4000-8000-000000000032',
                            '2027-01-01', '2027-01-01', 1000) $$,
  '23503', null, '003 AC-9.1 an income entry can''t belong to another house''s income');
select throws_ok($$ insert into finance.income_entries (house_id, source, member_id, month, received_on, amount)
                    values ('11111111-0000-4000-8000-000000000031', 'one_off', 'bbbbbbbb-0000-4000-8000-000000000031',
                            '2027-01-01', '2027-01-03', 1000) $$,
  '23503', null, '003 AC-9.1 income can''t be another house''s member''s');

-- Moving a month row or a refund to another expense checks the expense it left.
insert into fixture select 'first', pg_temp.expense_a(100, array[100]);
insert into fixture select 'second', pg_temp.expense_a(100, array[100], '{}', array['2027-04-01'::date]);
-- In one statement: the second expense's own month (April) goes, and the
-- first's (March) moves over to it. The second then adds up; the first is left with nothing.
select throws_like($$ with gone as (
                        update finance.expense_months set deleted_at = now()
                        where expense_id = (select id from fixture where name = 'second'))
                      update finance.expense_months set expense_id = (select id from fixture where name = 'second')
                      where expense_id = (select id from fixture where name = 'first') $$,
  '%HOMI_EXPENSE_MONTHS%',
  'moving a month row to another expense checks the expense it left');

-- ---- Bills and income ---------------------------------------------------------------

select throws_ok($$ insert into finance.recurring_expenses (house_id, name, frequency, counting, is_fixed, first_due_on)
                    values ('11111111-0000-4000-8000-000000000031', 'Electricity', 'bimonthly', 'spread', false, '2027-03-15') $$,
  '23514', null, 'a spread bill says which months it covers');
select throws_ok($$ insert into finance.recurring_expenses (house_id, name, frequency, counting, spread_side, is_fixed, first_due_on)
                    values ('11111111-0000-4000-8000-000000000031', 'Gym', 'monthly', 'paid_month', 'before', true, '2027-03-01') $$,
  '23514', null, 'only a spread bill has a side');
select throws_ok($$ update finance.recurring_expenses set ends_on = '2026-12-31'
                    where id = 'b1000000-0000-4000-8000-000000000031' $$,
  '23514', null, 'a bill ends on or after its first payment');
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-02-01', 'confirmed') $$,
  '23514', null, 'a confirmed period names its expense');
insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status, amount)
values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031', '2027-02-01', 'expected', 1);
update finance.recurring_periods set deleted_at = now()
where recurring_expense_id = 'b1000000-0000-4000-8000-000000000031' and due_month = '2027-02-01';
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-02-01', 'expected') $$,
  '23505', null, 'SC-004 a period has one row per bill and month, a skipped one included');
select throws_ok($$ insert into finance.recurring_periods (house_id, recurring_expense_id, due_month, status, payment_method)
                    values ('11111111-0000-4000-8000-000000000031', 'b1000000-0000-4000-8000-000000000031',
                            '2027-03-01', 'expected', 'bitcoin') $$,
  '23514', null, 'a period''s method is a payment method or none');

insert into finance.incomes (id, house_id, name, starts_month)
values ('1c000000-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000031', 'Child allowance', '2027-01-01');
select throws_ok($$ insert into finance.incomes (house_id, name, starts_month)
                    values ('11111111-0000-4000-8000-000000000031', 'Bonus', '2027-01-15') $$,
  '23514', null, 'a month is stored as its first day');
insert into finance.income_entries (house_id, source, income_id, month, received_on, amount)
values ('11111111-0000-4000-8000-000000000031', 'recurring', '1c000000-0000-4000-8000-000000000031',
        '2027-01-01', '2027-01-01', 17300);
update finance.income_entries set deleted_at = now() where income_id = '1c000000-0000-4000-8000-000000000031';
select throws_ok($$ insert into finance.income_entries (house_id, source, income_id, month, received_on, amount)
                    values ('11111111-0000-4000-8000-000000000031', 'recurring', '1c000000-0000-4000-8000-000000000031',
                            '2027-01-01', '2027-01-01', 17300) $$,
  '23505', null, 'SC-004 a recurring income has one entry per month, a deleted one included');
select throws_ok($$ insert into finance.income_entries (house_id, source, month, received_on, amount)
                    values ('11111111-0000-4000-8000-000000000031', 'one_off', '2027-01-01', '2027-02-03', 50000) $$,
  '23514', null, 'an entry counts in the month of its date');
select throws_ok($$ insert into finance.income_entries (house_id, source, month, received_on, amount)
                    values ('11111111-0000-4000-8000-000000000031', 'recurring', '2027-02-01', '2027-02-03', 50000) $$,
  '23514', null, 'a recurring entry names its income');

-- ---- Only the house's members (AC-9.1, AC-9.2) ------------------------------------

-- House B's expense (above) is what the reads and changes below look for.

-- As Adult A.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000031", "email": "fin-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from finance.categories where house_id = '22222222-0000-4000-8000-000000000032'), 0,
  '003 AC-9.1 a member of House A sees none of House B''s categories');
select is((select count(*)::int from finance.expenses where house_id = '22222222-0000-4000-8000-000000000032'), 0,
  '003 AC-9.1 a member of House A sees none of House B''s expenses');
select ok((select count(*)::int from finance.categories where house_id = '11111111-0000-4000-8000-000000000031') >= 14,
  '003 AC-9.3 an adult sees their own house''s categories');
select results_eq(
  $$ with u as (update finance.categories set hidden = true
                where id = 'cb000000-0000-4000-8000-000000000031' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  '003 AC-9.1 a member of House A changes nothing of House B''s');
select throws_ok($$ insert into finance.tags (house_id, name) values ('22222222-0000-4000-8000-000000000032', 'Intruder') $$,
  '42501', null, '003 AC-9.1 a member of House A can''t add to House B''s money');
select throws_ok($$ select finance.add_default_categories('22222222-0000-4000-8000-000000000032') $$,
  '42501', null, '003 AC-9.1 a member can''t add categories to another house');
select lives_ok($$ insert into finance.tags (house_id, name) values ('11111111-0000-4000-8000-000000000031', 'Summer') $$,
  '003 AC-9.3 an adult adds to their own house''s money');
select is((select created_by from finance.tags where name = 'Summer'), 'aaaaaaaa-0000-4000-8000-000000000032'::uuid,
  '003 AC-9.4 a money change records who made it');
select throws_ok($$ insert into identity.setup_steps (house_id, step)
                    values ('11111111-0000-4000-8000-000000000031', 'money') $$,
  '42501', null, 'only admins finish the money setup step');

-- As Admin A.
reset role;
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000031", "email": "fin-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into identity.setup_steps (house_id, step)
                   values ('11111111-0000-4000-8000-000000000031', 'money') $$,
  'an admin finishes the money setup step (house-wide)');

-- As a newcomer, then as a removed member of House A.
reset role;
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-000000000031", "email": "fin-newcomer@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from finance.categories), 0,
  '003 AC-9.2 a newcomer sees no money at all');
reset role;
select set_config('request.jwt.claims',
  '{"sub": "e0000000-0000-4000-8000-000000000031", "email": "fin-removed@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from finance.expenses where house_id = '11111111-0000-4000-8000-000000000031'), 0,
  '003 AC-9.2 a removed member sees none of the house''s money');
select results_eq(
  $$ with u as (update finance.tags set name = 'Renamed', deleted_at = now()
                where house_id = '11111111-0000-4000-8000-000000000031' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  '003 AC-9.2 a removed member changes and deletes nothing of the house''s money');
select throws_ok($$ insert into finance.tags (house_id, name) values ('11111111-0000-4000-8000-000000000031', 'Back door') $$,
  '42501', null, '003 AC-9.2 a removed member can''t add to the house''s money');
reset role;

-- ---- The migration's backfill (AC-7.1) -------------------------------------------

-- Migration 0012 ran this over every house that existed, as the migration
-- role. Running it again over every house now (as that role, in this rolled-
-- back test) gives each house its categories and leaves the ones that had
-- them alone.
select finance.add_default_categories(h.id) from identity.houses h;
select is_empty(
  $$ select h.id from identity.houses h
     where (select count(distinct c.default_key) from finance.categories c
            where c.house_id = h.id) <> 14 $$,
  '003 AC-7.1 the backfill gives every house exactly the 14 default categories');

-- ---- The release switch (FR-029) ---------------------------------------------------

select is((select enabled_in_production from platform.release_switches where feature = 'finance'), false,
  'the finance switch exists and starts off');

select * from finish();
rollback;
