-- Spec 007, T001: the tasks schema's rules (specs/007-tasks-events/data-model.md;
-- research R1, R2, R4, R5). Rows are this test's own, so it passes with or
-- without the seed data.
begin;
select plan(106);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000071', 'tasks-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000071', 'tasks-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000071', 'tasks-admin-b@example.com'),
  ('c0000000-0000-4000-8000-000000000071', 'tasks-newcomer@example.com'),
  ('e0000000-0000-4000-8000-000000000071', 'tasks-removed@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000071', 'Tasks House A'),
  ('22222222-0000-4000-8000-000000000072', 'Tasks House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000071', '11111111-0000-4000-8000-000000000071',
   'a0000000-0000-4000-8000-000000000071', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000072', '11111111-0000-4000-8000-000000000071',
   'b0000000-0000-4000-8000-000000000071', 'Adult A', 2, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000071', '22222222-0000-4000-8000-000000000072',
   'd0000000-0000-4000-8000-000000000071', 'Admin B', 4, 'admin');
insert into identity.members (id, house_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000073', '11111111-0000-4000-8000-000000000071', 'Kid A', 3, 'kid');
insert into identity.members (id, house_id, user_id, display_name, color, role, removed_at, removed_reason) values
  ('aaaaaaaa-0000-4000-8000-000000000074', '11111111-0000-4000-8000-000000000071',
   'e0000000-0000-4000-8000-000000000071', 'Removed A', 5, 'adult', now(), 'removed');

-- Fixture rows in both houses.
insert into tasks.events (id, house_id, title, kind, start_on) values
  ('5a000000-0000-4000-8000-000000000071', '11111111-0000-4000-8000-000000000071', 'Holiday meal', 'all_day', '2026-12-25'),
  ('5b000000-0000-4000-8000-000000000071', '22222222-0000-4000-8000-000000000072', 'B meal', 'all_day', '2026-12-25');
insert into tasks.tasks (id, house_id, type, title) values
  ('6a000000-0000-4000-8000-000000000071', '11111111-0000-4000-8000-000000000071', 'todo', 'Fix the sink'),
  ('6b000000-0000-4000-8000-000000000071', '22222222-0000-4000-8000-000000000072', 'todo', 'B task');
insert into tasks.series (id, house_id, frequency, weekdays, starts_on, type, title) values
  ('7a000000-0000-4000-8000-000000000071', '11111111-0000-4000-8000-000000000071', 'weekly', '{0,3}', '2026-12-13', 'todo', 'Trash'),
  ('7b000000-0000-4000-8000-000000000071', '22222222-0000-4000-8000-000000000072', 'daily', null, '2026-12-13', 'todo', 'B trash');

-- ---- Text rules -------------------------------------------------------------------------

select throws_ok($$ insert into tasks.tasks (house_id, type, title) values ('11111111-0000-4000-8000-000000000071', 'todo', '') $$,
  '23514', null, 'a task needs a title');
select throws_ok($$ insert into tasks.tasks (house_id, type, title) values ('11111111-0000-4000-8000-000000000071', 'todo', repeat('a', 101)) $$,
  '23514', null, 'a title is at most 100 characters');
select throws_ok($$ insert into tasks.tasks (house_id, type, title) values ('11111111-0000-4000-8000-000000000071', 'todo', ' Fix  it') $$,
  '23514', null, 'a title is stored trimmed, with single spaces');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, description) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', repeat('a', 2001)) $$,
  '23514', null, 'a description is at most 2,000 characters');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, description) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', E'Line one\n') $$,
  '23514', null, 'a description can''t end in a new line');
select lives_ok($$ insert into tasks.tasks (house_id, type, title, description) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', E'Line one\nLine two') $$,
  'a description may have several lines');
select throws_ok($$ insert into tasks.tasks (house_id, type, title) values ('11111111-0000-4000-8000-000000000071', 'chore', 'T') $$,
  '23514', null, 'a task is a to-do or an appointment');

-- ---- To-dos and appointments (AC-3.1) ---------------------------------------------------

select throws_ok($$ insert into tasks.tasks (house_id, type, title, starts_at) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', now()) $$,
  '23514', null, 'a to-do has no start time');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, location) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', 'Home') $$,
  '23514', null, 'a to-do has no location');
select throws_ok($$ insert into tasks.tasks (house_id, type, title) values ('11111111-0000-4000-8000-000000000071', 'appointment', 'T') $$,
  '23514', null, 'an appointment needs a start');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, starts_at, due_on) values ('11111111-0000-4000-8000-000000000071', 'appointment', 'T', now(), current_date) $$,
  '23514', null, 'an appointment has no due date');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, starts_at, ends_at) values ('11111111-0000-4000-8000-000000000071', 'appointment', 'T', now(), now() - interval '1 minute') $$,
  '23514', null, 'an appointment ends after it starts');
select lives_ok($$ insert into tasks.tasks (house_id, type, title, starts_at, ends_at, location)
                   values ('11111111-0000-4000-8000-000000000071', 'appointment', 'Dentist', now(), now() + interval '30 minutes', 'Herzl 1') $$,
  'an appointment has a start, an end and a place');

-- ---- Statuses (research R2) ---------------------------------------------------------------

select throws_ok($$ insert into tasks.tasks (house_id, type, title, status) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', 'waiting') $$,
  '23514', null, 'a waiting task has an assignee');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, status, assignee_id) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', 'open', 'aaaaaaaa-0000-4000-8000-000000000071') $$,
  '23514', null, 'an open task has no assignee');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, status) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', 'later') $$,
  '23514', null, 'a status is one of the five');
select lives_ok($$ insert into tasks.tasks (house_id, type, title, status, assignee_id, assigned_by)
                   values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', 'accepted', 'aaaaaaaa-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071') $$,
  'an accepted task has an assignee');
select throws_ok($$ update tasks.tasks set status = 'done' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23514', null, 'a done task has who, when and the status before, together');
select lives_ok($$ update tasks.tasks set status = 'done', done_at = now(), done_by = 'aaaaaaaa-0000-4000-8000-000000000072', status_before_done = 'open'
                   where id = '6a000000-0000-4000-8000-000000000071' $$,
  'a task is marked done with who, when and the status before');
select throws_ok($$ update tasks.tasks set status = 'open' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23514', null, 'leaving done clears the done fields together');
select lives_ok($$ update tasks.tasks set status = 'open', done_at = null, done_by = null, status_before_done = null
                   where id = '6a000000-0000-4000-8000-000000000071' $$,
  'not done after all clears the done fields');
select throws_ok($$ update tasks.tasks set status = 'cancelled' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23514', null, 'a cancelled task has who and when');
select throws_ok($$ update tasks.tasks set decline_reason = 'Abroad' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23514', null, 'a decline reason needs who declined');
select throws_ok($$ update tasks.tasks set decline_reason = repeat('a', 201), declined_by = 'aaaaaaaa-0000-4000-8000-000000000072'
                    where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23514', null, 'a decline reason is at most 200 characters');

-- ---- Occurrences (research R5) ---------------------------------------------------------------

select throws_ok($$ insert into tasks.tasks (house_id, type, title, series_id) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', '7a000000-0000-4000-8000-000000000071') $$,
  '23514', null, 'an occurrence has its date and number');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, detached) values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', true) $$,
  '23514', null, 'only an occurrence can be changed "just this one"');
select lives_ok($$ insert into tasks.tasks (house_id, type, title, series_id, occurs_on, occurrence_number, due_on)
                   values ('11111111-0000-4000-8000-000000000071', 'todo', 'Trash', '7a000000-0000-4000-8000-000000000071', '2026-12-13', 0, '2026-12-13') $$,
  'an occurrence belongs to its series on its date');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, series_id, occurs_on, occurrence_number)
                    values ('11111111-0000-4000-8000-000000000071', 'todo', 'Trash', '7a000000-0000-4000-8000-000000000071', '2026-12-13', 1) $$,
  '23505', null, 'a series has one occurrence per date');

-- ---- Series rules ---------------------------------------------------------------------------

select throws_ok($$ insert into tasks.series (house_id, frequency, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'weekly', current_date, 'todo', 'T') $$,
  '23514', null, 'a weekly series has its days');
select throws_ok($$ insert into tasks.series (house_id, frequency, weekdays, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'weekly', '{0,0}', current_date, 'todo', 'T') $$,
  '23514', null, 'each day of the week once');
select throws_ok($$ insert into tasks.series (house_id, frequency, weekdays, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'weekly', '{7}', current_date, 'todo', 'T') $$,
  '23514', null, 'days of the week are 0 to 6');
select throws_ok($$ insert into tasks.series (house_id, frequency, weekdays, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'daily', '{1}', current_date, 'todo', 'T') $$,
  '23514', null, 'only a weekly series has days of the week');
select throws_ok($$ insert into tasks.series (house_id, frequency, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'monthly', current_date, 'todo', 'T') $$,
  '23514', null, 'a monthly series has a date or a weekday');
select throws_ok($$ insert into tasks.series (house_id, frequency, month_day, month_week, month_weekday, starts_on, type, title)
                    values ('11111111-0000-4000-8000-000000000071', 'monthly', 5, 2, 2, current_date, 'todo', 'T') $$,
  '23514', null, 'a monthly series has a date or a weekday, not both');
select throws_ok($$ insert into tasks.series (house_id, frequency, month_week, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'monthly', 2, current_date, 'todo', 'T') $$,
  '23514', null, 'the nth weekday has both its week and its day');
select lives_ok($$ insert into tasks.series (house_id, frequency, month_week, month_weekday, starts_on, type, title)
                   values ('11111111-0000-4000-8000-000000000071', 'monthly', 2, 2, current_date, 'todo', 'Second Tuesday') $$,
  'a monthly series on the second Tuesday');
select throws_ok($$ insert into tasks.series (house_id, frequency, interval, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'daily', 0, current_date, 'todo', 'T') $$,
  '23514', null, 'every N is 1 or more');
select throws_ok($$ insert into tasks.series (house_id, frequency, end_count, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'daily', 0, current_date, 'todo', 'T') $$,
  '23514', null, 'after N times is 1 or more');
select throws_ok($$ insert into tasks.series (house_id, frequency, starts_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'daily', current_date, 'appointment', 'T') $$,
  '23514', null, 'an appointment series has a start time');
select throws_ok($$ insert into tasks.series (house_id, frequency, starts_on, ends_on, type, title) values ('11111111-0000-4000-8000-000000000071', 'daily', current_date, current_date - 2, 'todo', 'T') $$,
  '23514', null, 'a series doesn''t end before it starts');
select lives_ok($$ insert into tasks.series_rotation (house_id, series_id, member_id, position) values
                   ('11111111-0000-4000-8000-000000000071', '7a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071', 0),
                   ('11111111-0000-4000-8000-000000000071', '7a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000072', 1) $$,
  'a rotation between two adults, in order');
select throws_ok($$ insert into tasks.series_rotation (house_id, series_id, member_id, position) values
                    ('11111111-0000-4000-8000-000000000071', '7a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071', 2) $$,
  '23505', null, 'a member is in a rotation once');
select lives_ok($$ insert into tasks.series_acceptances (house_id, series_id, member_id) values
                   ('11111111-0000-4000-8000-000000000071', '7a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000072') $$,
  'a member accepts a series');
select throws_ok($$ insert into tasks.series_acceptances (house_id, series_id, member_id) values
                    ('11111111-0000-4000-8000-000000000071', '7a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000072') $$,
  '23505', null, 'a member accepts a series once');

-- ---- Events (AC-6.1, AC-6.2) ----------------------------------------------------------------

select throws_ok($$ insert into tasks.events (house_id, title, kind, start_on) values ('11111111-0000-4000-8000-000000000071', 'E', 'slot', current_date) $$,
  '23514', null, 'a time slot has a start time, not a date range');
select throws_ok($$ insert into tasks.events (house_id, title, kind, start_on, end_on) values ('11111111-0000-4000-8000-000000000071', 'E', 'all_day', current_date, current_date + 1) $$,
  '23514', null, 'an all-day event is on one date');
select throws_ok($$ insert into tasks.events (house_id, title, kind, start_on, end_on) values ('11111111-0000-4000-8000-000000000071', 'E', 'days', current_date, current_date) $$,
  '23514', null, 'a range of days ends after it starts');
select lives_ok($$ insert into tasks.events (house_id, title, kind, start_on, end_on, location) values ('11111111-0000-4000-8000-000000000071', 'Hotel vacation', 'days', '2026-12-03', '2026-12-07', 'Eilat') $$,
  'a multi-day event');
select throws_ok($$ insert into tasks.events (house_id, title, kind, starts_at, ends_at) values ('11111111-0000-4000-8000-000000000071', 'E', 'slot', now(), now() - interval '1 hour') $$,
  '23514', null, 'a time slot ends after it starts');
select throws_ok($$ insert into tasks.event_participants (house_id, event_id) values ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071') $$,
  '23514', null, 'a participant is a member or a guest');
select throws_ok($$ insert into tasks.event_participants (house_id, event_id, member_id, guest_name)
                    values ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071', 'Grandma') $$,
  '23514', null, 'a participant is a member or a guest, not both');
select lives_ok($$ insert into tasks.event_participants (house_id, event_id, member_id) values
                   ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000073') $$,
  'a kid takes part in an event');
select lives_ok($$ insert into tasks.event_participants (house_id, event_id, guest_name) values
                   ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071', 'Grandma') $$,
  'a guest takes part by name');
select throws_ok($$ insert into tasks.event_participants (house_id, event_id, member_id) values
                    ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000073') $$,
  '23505', null, 'a member takes part once');

-- ---- References stay inside the house (AC-10.1) ------------------------------------------

select throws_ok($$ update tasks.tasks set status = 'accepted', assignee_id = 'bbbbbbbb-0000-4000-8000-000000000071'
                    where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a task can''t be assigned to another house''s member');
select throws_ok($$ update tasks.tasks set event_id = '5b000000-0000-4000-8000-000000000071' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a task can''t be linked to another house''s event');
select throws_ok($$ insert into tasks.task_for_whom (house_id, task_id, member_id)
                    values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071', 'bbbbbbbb-0000-4000-8000-000000000071') $$,
  '23503', null, '007 AC-10.1 a task can''t be for another house''s member');
select throws_ok($$ insert into tasks.task_for_whom (house_id, task_id, member_id)
                    values ('11111111-0000-4000-8000-000000000071', '6b000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000073') $$,
  '23503', null, '007 AC-10.1 "for whom" can''t point at another house''s task');
select throws_ok($$ insert into tasks.comments (house_id, task_id, author_id, body)
                    values ('11111111-0000-4000-8000-000000000071', '6b000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071', 'Hi') $$,
  '23503', null, '007 AC-10.1 a comment can''t be put on another house''s task');
select throws_ok($$ insert into tasks.event_participants (house_id, event_id, member_id)
                    values ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071', 'bbbbbbbb-0000-4000-8000-000000000071') $$,
  '23503', null, '007 AC-10.1 another house''s member can''t take part in an event');
select throws_ok($$ insert into tasks.series_rotation (house_id, series_id, member_id, position)
                    values ('11111111-0000-4000-8000-000000000071', '7b000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071', 0) $$,
  '23503', null, '007 AC-10.1 a rotation can''t be added to another house''s series');
select throws_ok($$ insert into tasks.tasks (house_id, type, title, series_id, occurs_on, occurrence_number)
                    values ('11111111-0000-4000-8000-000000000071', 'todo', 'T', '7b000000-0000-4000-8000-000000000071', '2026-12-14', 0) $$,
  '23503', null, '007 AC-10.1 a task can''t be an occurrence of another house''s series');

select throws_ok($$ update tasks.series set assignee_id = 'bbbbbbbb-0000-4000-8000-000000000071' where id = '7a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a series can''t be assigned to another house''s member');
select throws_ok($$ update tasks.series set event_id = '5b000000-0000-4000-8000-000000000071' where id = '7a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a series can''t be linked to another house''s event');
select throws_ok($$ insert into tasks.series_acceptances (house_id, series_id, member_id)
                    values ('11111111-0000-4000-8000-000000000071', '7b000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071') $$,
  '23503', null, '007 AC-10.1 an acceptance can''t be for another house''s series');
select throws_ok($$ insert into tasks.series_acceptances (house_id, series_id, member_id)
                    values ('11111111-0000-4000-8000-000000000071', '7a000000-0000-4000-8000-000000000071', 'bbbbbbbb-0000-4000-8000-000000000071') $$,
  '23503', null, '007 AC-10.1 another house''s member can''t accept a series');
select throws_ok($$ insert into tasks.event_participants (house_id, event_id, member_id)
                    values ('11111111-0000-4000-8000-000000000071', '5b000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071') $$,
  '23503', null, '007 AC-10.1 a member can''t take part in another house''s event');
select throws_ok($$ insert into tasks.comments (house_id, task_id, author_id, body)
                    values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071', 'bbbbbbbb-0000-4000-8000-000000000071', 'Hi') $$,
  '23503', null, '007 AC-10.1 a comment''s author is a member of its house');
select throws_ok($$ update tasks.tasks set status = 'waiting', assignee_id = 'aaaaaaaa-0000-4000-8000-000000000071', assigned_by = 'bbbbbbbb-0000-4000-8000-000000000071' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a task can''t be assigned by another house''s member');
select throws_ok($$ update tasks.tasks set declined_by = 'bbbbbbbb-0000-4000-8000-000000000071' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a task can''t be declined by another house''s member');
select throws_ok($$ update tasks.tasks set status = 'done', done_at = now(), done_by = 'bbbbbbbb-0000-4000-8000-000000000071', status_before_done = 'open' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a task can''t be done by another house''s member');
select throws_ok($$ update tasks.tasks set status = 'cancelled', cancelled_at = now(), cancelled_by = 'bbbbbbbb-0000-4000-8000-000000000071' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23503', null, '007 AC-10.1 a task can''t be cancelled by another house''s member');

-- ---- Audit (AC-10.2) ----------------------------------------------------------------------

select ok(exists (select 1 from platform.audit_log
                  where table_name = 'tasks.tasks' and row_id = '6a000000-0000-4000-8000-000000000071' and action = 'update'
                    and before ->> 'status' = 'open' and after ->> 'status' = 'done'),
  '007 AC-10.2 a tasks change is in the audit log with before and after');

-- ---- Reminders and the house's defaults (spec 008, T013) ----------------------------------------

select is((select reminder from tasks.tasks where id = '6a000000-0000-4000-8000-000000000071'), 'day_before',
  '008 AC-4.1 a task''s reminder starts at 1 day before');
select is((select reminder from tasks.events where id = '5a000000-0000-4000-8000-000000000071'), 'day_before',
  '008 AC-4.3 an event''s reminder starts at the day before');
select throws_ok($$ update tasks.tasks set reminder = 'tomorrow' where id = '6a000000-0000-4000-8000-000000000071' $$,
  '23514', null, '008 AC-4.1 a task''s reminder is one of the choices');
select throws_ok($$ update tasks.events set reminder = 'month_before' where id = '5a000000-0000-4000-8000-000000000071' $$,
  '23514', null, '008 AC-4.3 an event''s reminder is one of the choices');
select is((select reminder from tasks.series limit 1), 'day_before',
  '008 AC-4.8 a series has a reminder for its occurrences');
select lives_ok($$ insert into tasks.house_defaults (house_id, task_reminder, event_reminder)
                   values ('11111111-0000-4000-8000-000000000071', 'two_days_before', 'week_before') $$,
  '008 AC-4.5 a house has reminder defaults');
select throws_ok($$ insert into tasks.house_defaults (house_id) values ('11111111-0000-4000-8000-000000000071') $$,
  '23505', null, '008 AC-4.5 one row of defaults per house');
select throws_ok($$ insert into tasks.house_defaults (house_id, task_reminder)
                    values ('22222222-0000-4000-8000-000000000072', 'hour_before') $$,
  '23514', null, '008 AC-4.5 "1 hour before" isn''t a default (not everything has a time)');
select is((select count(*)::int from pg_indexes where indexname in ('tasks_reminders_due', 'events_reminders_due')), 2,
  'the reminders job has its indexes');

-- ---- Only the house's members (AC-10.1), comments by their author (AC-7.2) ------------------

-- As Adult A.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000071", "email": "tasks-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is((select count(*)::int from tasks.tasks where house_id = '22222222-0000-4000-8000-000000000072'), 0,
  '007 AC-10.1 a member of House A sees none of House B''s tasks');
select is((select count(*)::int from tasks.events where house_id = '22222222-0000-4000-8000-000000000072'), 0,
  '007 AC-10.1 a member of House A sees none of House B''s events');
select throws_ok($$ insert into tasks.house_defaults (house_id) values ('22222222-0000-4000-8000-000000000072') $$,
  '42501', null, '008 AC-4.5 a member of House A can''t set House B''s defaults');
select results_eq(
  $$ with u as (update tasks.tasks set title = 'Mine' where id = '6b000000-0000-4000-8000-000000000071' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  '007 AC-10.1 a member of House A changes nothing of House B''s');
select throws_ok($$ insert into tasks.tasks (house_id, type, title) values ('22222222-0000-4000-8000-000000000072', 'todo', 'Mine') $$,
  '42501', null, '007 AC-10.1 a member of House A can''t add a task to House B');
select lives_ok($$ insert into tasks.comments (id, house_id, task_id, author_id, body)
                   values ('8a000000-0000-4000-8000-000000000071', '11111111-0000-4000-8000-000000000071',
                     '6a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000072', 'Need a new washer') $$,
  'an adult comments on a task of their house');
select is((select created_by from tasks.comments where id = '8a000000-0000-4000-8000-000000000071'),
  'aaaaaaaa-0000-4000-8000-000000000072'::uuid,
  '007 AC-10.2 a tasks change records who made it');
select throws_ok($$ insert into tasks.comments (house_id, task_id, author_id, body)
                    values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071', 'aaaaaaaa-0000-4000-8000-000000000071', 'As someone else') $$,
  '42501', null, '007 AC-7.2 a comment is written in your own name');

-- As Admin A: the comment isn't theirs.
reset role;
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000071", "email": "tasks-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select results_eq(
  $$ with u as (update tasks.comments set body = 'Changed' where id = '8a000000-0000-4000-8000-000000000071' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  '007 AC-7.2 only the author can edit or delete a comment');

-- As a newcomer, then as a removed member of House A.
reset role;
select set_config('request.jwt.claims',
  '{"sub": "c0000000-0000-4000-8000-000000000071", "email": "tasks-newcomer@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from tasks.tasks), 0,
  '007 AC-10.1 a newcomer sees no tasks at all');
reset role;
select set_config('request.jwt.claims',
  '{"sub": "e0000000-0000-4000-8000-000000000071", "email": "tasks-removed@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from tasks.tasks where house_id = '11111111-0000-4000-8000-000000000071'), 0,
  '007 AC-10.1 a removed member sees none of the house''s tasks');
reset role;

-- ---- Photos on tasks and events (T016; AC-7.3) ------------------------------------------------

select ok(tasks.photo_house('11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000001.webp')
          = '11111111-0000-4000-8000-000000000071'::uuid,
  '007 AC-7.3 a task photo path names its house');
select ok(tasks.photo_house('11111111-0000-4000-8000-000000000071/events/5a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000001.jpg')
          = '11111111-0000-4000-8000-000000000071'::uuid,
  '007 AC-7.3 an event photo path names its house');
select ok(tasks.photo_house('11111111-0000-4000-8000-000000000071/house/0f0f0f0f-0000-4000-8000-000000000001.jpg') is null
          and tasks.photo_house('11111111-0000-4000-8000-000000000071/tasks/0f0f0f0f-0000-4000-8000-000000000001.jpg') is null
          and tasks.photo_house('11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/../x.jpg') is null
          and tasks.photo_house('11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000001.png') is null,
  '007 AC-7.3 the tasks path functions accept only the two new shapes');
select throws_ok($$ insert into tasks.task_photos (house_id, task_id, path, size)
                    values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071',
                            '11111111-0000-4000-8000-000000000071/tasks/6b000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000001.webp', 100) $$,
  '23514', null, 'a task photo''s file is stored under that task');
select throws_ok($$ insert into tasks.task_photos (house_id, task_id, path, size)
                    values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071',
                            '11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000001.webp', 307201) $$,
  '23514', null, 'a task photo is at most 300 KB');
select lives_ok($$ insert into tasks.task_photos (house_id, task_id, path, size)
                   select '11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071',
                          '11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-0000000000' || lpad(n::text, 2, '0') || '.webp', 100
                   from generate_series(1, 10) n $$,
  '007 AC-7.3 a task takes 10 photos');
select throws_ok($$ insert into tasks.task_photos (house_id, task_id, path, size)
                    values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071',
                            '11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000011.webp', 100) $$,
  '23514', null, '007 AC-7.3 the 11th photo on a task is refused');
update tasks.task_photos set deleted_at = now()
  where path like '%0f0f0f0f-0000-4000-8000-000000000001.webp';
select lives_ok($$ insert into tasks.task_photos (house_id, task_id, path, size)
                   values ('11111111-0000-4000-8000-000000000071', '6a000000-0000-4000-8000-000000000071',
                           '11111111-0000-4000-8000-000000000071/tasks/6a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000011.webp', 100) $$,
  '007 AC-7.4 a removed photo makes room for another');
select throws_ok($$ update tasks.task_photos set deleted_at = null
                    where path like '%0f0f0f0f-0000-4000-8000-000000000001.webp' $$,
  '23514', null, '007 AC-7.4 a removed photo can''t come back as the 11th');
select lives_ok($$ insert into tasks.event_photos (house_id, event_id, path, size)
                   values ('11111111-0000-4000-8000-000000000071', '5a000000-0000-4000-8000-000000000071',
                           '11111111-0000-4000-8000-000000000071/events/5a000000-0000-4000-8000-000000000071/0f0f0f0f-0000-4000-8000-000000000001.webp', 100) $$,
  '007 AC-7.3 an event takes photos too');
select is((select count(*)::int from pg_policies where tablename = 'objects' and schemaname = 'storage'
            and policyname in ('photos_tasks_read', 'photos_tasks_upload')), 2,
  '007 AC-7.5 the bucket has the tasks read and upload rules');
select is((select count(*)::int from pg_policies where tablename = 'objects' and schemaname = 'storage'
            and policyname like 'photos_tasks%' and cmd in ('UPDATE', 'DELETE')), 0,
  '007 AC-7.4 no rule changes or deletes a task photo''s file');

-- ---- The release switch ----------------------------------------------------------------------

select is((select enabled_in_production from platform.release_switches where feature = 'tasks'), false,
  'the tasks switch exists, off');

select * from finish();
rollback;
