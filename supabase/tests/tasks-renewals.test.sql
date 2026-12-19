-- Spec 010, T002: the renewal columns on tasks (specs/010-documents-renewals/
-- data-model.md, "tasks.tasks (two new columns)"; research R3). Rows are
-- this test's own, so it passes with or without the seed data.
begin;
select plan(5);

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000111', 'Renewals House');

select throws_ok($$ insert into tasks.tasks (house_id, type, title, due_on, renewal_kind)
                    values ('11111111-0000-4000-8000-000000000111', 'todo', 'Car insurance', '2027-03-31', 'renew') $$,
  '23514', null, 'a renewal kind without its document is refused');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, due_on, renewal_document_id)
                    values ('11111111-0000-4000-8000-000000000111', 'todo', 'Car insurance', '2027-03-31',
                            'd1000000-0000-4000-8000-000000000111') $$,
  '23514', null, 'a renewal document without its kind is refused');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, due_on, renewal_document_id, renewal_kind)
                    values ('11111111-0000-4000-8000-000000000111', 'todo', 'Car insurance', '2027-03-31',
                            'd1000000-0000-4000-8000-000000000111', 'licence') $$,
  '23514', null, 'an unknown renewal kind is refused');
select lives_ok($$ insert into tasks.tasks (house_id, type, title, due_on, renewal_document_id, renewal_kind)
                   values ('11111111-0000-4000-8000-000000000111', 'todo', 'Car insurance', '2027-03-31',
                           'd1000000-0000-4000-8000-000000000111', 'renew') $$,
  'a renewal task has both its document and its kind');
select lives_ok($$ insert into tasks.tasks (house_id, type, title, due_on)
                   values ('11111111-0000-4000-8000-000000000111', 'todo', 'Water the plants', '2027-03-31') $$,
  'an ordinary task has neither');

select * from finish();
rollback;
