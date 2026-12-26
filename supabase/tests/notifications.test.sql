-- Spec 008, T001: the notifications schema's rules (specs/008-notifications-today/data-model.md;
-- research R8, R10, R11). Rows are this test's own, so it passes with or
-- without the seed data.
begin;
select plan(100);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000081', 'notif-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000081', 'notif-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000081', 'notif-admin-b@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000081', 'Notifications House A'),
  ('22222222-0000-4000-8000-000000000082', 'Notifications House B');
insert into identity.members (id, house_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000083', '11111111-0000-4000-8000-000000000081', 'Kid A', 3, 'kid');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000081', '11111111-0000-4000-8000-000000000081',
   'a0000000-0000-4000-8000-000000000081', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000082', '11111111-0000-4000-8000-000000000081',
   'b0000000-0000-4000-8000-000000000081', 'Adult A', 2, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000081', '22222222-0000-4000-8000-000000000082',
   'd0000000-0000-4000-8000-000000000081', 'Admin B', 4, 'admin');

-- Device keys made up at run time: key-shaped text is never committed
-- (the secret scan), and these are only checked for their shape.
create function pg_temp.fake_p256dh() returns text language sql volatile as $$
  select 'B' || substr(md5(random()::text) || md5(random()::text) || md5(random()::text), 1, 86);
$$;
create function pg_temp.fake_auth() returns text language sql volatile as $$
  select substr(md5(random()::text), 1, 22);
$$;

-- Fixture rows: one in every table for Admin A, and a device and a notification for Admin B.
insert into notifications.push_subscriptions (id, house_id, member_id, endpoint, p256dh, auth, label) values
  ('5a000000-0000-4000-8000-000000000081', '11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081',
   'https://fcm.googleapis.com/fcm/send/admin-a-device', pg_temp.fake_p256dh(), pg_temp.fake_auth(), 'Chrome on Windows'),
  ('5b000000-0000-4000-8000-000000000081', '22222222-0000-4000-8000-000000000082', 'bbbbbbbb-0000-4000-8000-000000000081',
   'https://web.push.apple.com/admin-b-device', pg_temp.fake_p256dh(), pg_temp.fake_auth(), 'iPhone');
insert into notifications.queue (id, house_id, member_id, type, link) values
  ('6a000000-0000-4000-8000-000000000081', '11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'test', '/profile/notifications'),
  ('6b000000-0000-4000-8000-000000000081', '22222222-0000-4000-8000-000000000082', 'bbbbbbbb-0000-4000-8000-000000000081', 'test', '/profile/notifications');
insert into notifications.deliveries (id, house_id, member_id, queue_id, subscription_id) values
  ('7a000000-0000-4000-8000-000000000081', '11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081',
   '6a000000-0000-4000-8000-000000000081', '5a000000-0000-4000-8000-000000000081');
insert into notifications.preferences (id, house_id, member_id, type, enabled) values
  ('8a000000-0000-4000-8000-000000000081', '11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'going_shopping', false);
insert into notifications.quiet_hours (id, house_id, member_id, start_time, end_time) values
  ('9a000000-0000-4000-8000-000000000081', '11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', '22:00', '07:00');

-- ---- Devices: the push host list (R10) ----------------------------------------------------

create function pg_temp.add_device(endpoint text) returns void language sql as $$
  insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
  values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082', endpoint,
          pg_temp.fake_p256dh(), pg_temp.fake_auth(), 'Android');
$$;

select lives_ok($$ select pg_temp.add_device('https://fcm.googleapis.com/fcm/send/abc:APA91b') $$,
  'Google''s push service is allowed');
select lives_ok($$ select pg_temp.add_device('https://web.push.apple.com/QGuQyavXutnMcu') $$,
  'Apple''s push service is allowed');
select lives_ok($$ select pg_temp.add_device('https://updates.push.services.mozilla.com/wpush/v2/gAAAAA') $$,
  'Mozilla''s push service is allowed');
select lives_ok($$ select pg_temp.add_device('https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB') $$,
  'Microsoft''s push service is allowed');
select throws_ok($$ select pg_temp.add_device('https://push.example.com/send/abc') $$,
  '23514', null, 'a made-up push host is refused');
select throws_ok($$ select pg_temp.add_device('http://fcm.googleapis.com/fcm/send/abc') $$,
  '23514', null, 'a push address is https');
select throws_ok($$ select pg_temp.add_device('https://fcm.googleapis.com.example.com/fcm/send/abc') $$,
  '23514', null, 'a host that only starts like a push service is refused');
select throws_ok($$ select pg_temp.add_device('https://user@fcm.googleapis.com/fcm/send/abc') $$,
  '23514', null, 'a push address has no user name');
select throws_ok($$ select pg_temp.add_device('https://fcm.googleapis.com:8443/fcm/send/abc') $$,
  '23514', null, 'a push address has no port');
select throws_ok($$ select pg_temp.add_device('https://evilpush.apple.com.attacker.net/x') $$,
  '23514', null, 'Apple''s domain must be the end of the host');
select throws_ok($$ select pg_temp.add_device('https://fcm.googleapis.com/fcm/send/abc:APA91b') $$,
  '23505', null, 'one live row per device address');
update notifications.push_subscriptions set deleted_at = now()
  where endpoint = 'https://fcm.googleapis.com/fcm/send/abc:APA91b';
select lives_ok($$ select pg_temp.add_device('https://fcm.googleapis.com/fcm/send/abc:APA91b') $$,
  'a device turned off can be added again');

select throws_ok($$ insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082',
                            'https://fcm.googleapis.com/fcm/send/keys', 'not base64!', pg_temp.fake_auth(), 'Android') $$,
  '23514', null, 'a device''s public key is base64url');
select throws_ok($$ insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082',
                            'https://fcm.googleapis.com/fcm/send/keys', pg_temp.fake_p256dh(), '', 'Android') $$,
  '23514', null, 'a device''s secret is required');
select throws_ok($$ insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082',
                            'https://fcm.googleapis.com/fcm/send/keys', pg_temp.fake_p256dh(), pg_temp.fake_auth(), repeat('a', 61)) $$,
  '23514', null, 'a device label is at most 60 characters');
select throws_ok($$ insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082',
                            'https://fcm.googleapis.com/fcm/send/keys', pg_temp.fake_p256dh(), pg_temp.fake_auth(), ' Android') $$,
  '23514', null, 'a device label is trimmed');

-- ---- Notifications ------------------------------------------------------------------------

create function pg_temp.add_notification(type text, link text, actions text[] default '{}',
                                         actor uuid default null, dedupe text default null,
                                         member uuid default 'aaaaaaaa-0000-4000-8000-000000000082')
returns void language sql as $$
  insert into notifications.queue (house_id, member_id, type, link, actions, actor_member_id, dedupe_key)
  values ('11111111-0000-4000-8000-000000000081', member, type, link, actions, actor, dedupe);
$$;

select lives_ok($$ select pg_temp.add_notification('task_asked', '/tasks/6a000000', '{accept,decline}', 'aaaaaaaa-0000-4000-8000-000000000081') $$,
  'a notification has a type, a link inside Homi, its buttons and who caused it');
select throws_ok($$ select pg_temp.add_notification('task_moved', '/tasks/1') $$,
  '23514', null, 'a notification''s type is one of the catalog''s');
select throws_ok($$ select pg_temp.add_notification('task_asked', '/tasks/1', '{}', 'aaaaaaaa-0000-4000-8000-000000000082') $$,
  '23514', null, 'nobody is notified about their own action');
select throws_ok($$ select pg_temp.add_notification('test', 'https://example.com/') $$,
  '23514', null, 'a link is a path inside Homi');
select throws_ok($$ select pg_temp.add_notification('test', '//example.com/') $$,
  '23514', null, 'a link can''t lead to another site with two slashes');
select throws_ok($$ select pg_temp.add_notification('test', E'/\\example.com/') $$,
  '23514', null, 'a link can''t lead to another site with a backslash');
select throws_ok($$ select pg_temp.add_notification('test', E'/\t/example.com/') $$,
  '23514', null, 'a link can''t lead to another site with a tab browsers drop');
select throws_ok($$ select pg_temp.add_notification('test', E'/tasks\n') $$,
  '23514', null, 'a link has no line breaks');
select lives_ok($$ select pg_temp.add_notification('summary', '/') $$,
  'a link may be Today');
select throws_ok($$ select pg_temp.add_notification('task_asked', '/tasks/1', '{accept,delete}') $$,
  '23514', null, 'a notification''s buttons are from the known actions');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, link, subject_type)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082', 'test', '/', 'task') $$,
  '23514', null, 'a subject has its type and its id together');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, link, subject_type, subject_id)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082', 'test', '/', 'house', 'x') $$,
  '23514', null, 'a subject is a task, event, series, trip or bill period');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, link, params)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082', 'test', '/', '[1]') $$,
  '23514', null, 'a notification''s values are an object');
select lives_ok($$ select pg_temp.add_notification('task_unassigned_soon', '/tasks/1', '{take}', null, 'task:1:unassigned-soon') $$,
  'a notification may have a once-only key');
select throws_ok($$ select pg_temp.add_notification('task_unassigned_soon', '/tasks/1', '{take}', null, 'task:1:unassigned-soon') $$,
  '23505', null, 'a once-only key is used once per person');
select lives_ok($$ select pg_temp.add_notification('task_unassigned_soon', '/tasks/1', '{take}', null, 'task:1:unassigned-soon',
                                                   'aaaaaaaa-0000-4000-8000-000000000081') $$,
  'another person may have the same once-only key');

-- ---- Deliveries (FR-016) --------------------------------------------------------------------

select throws_ok($$ insert into notifications.deliveries (house_id, member_id, queue_id, subscription_id)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081',
                            '6a000000-0000-4000-8000-000000000081', '5a000000-0000-4000-8000-000000000081') $$,
  '23505', null, 'one delivery per notification and device');
select throws_ok($$ update notifications.deliveries set attempts = 6 where id = '7a000000-0000-4000-8000-000000000081' $$,
  '23514', null, 'a delivery is tried at most 5 times');
select throws_ok($$ update notifications.deliveries set last_error = repeat('a', 201) where id = '7a000000-0000-4000-8000-000000000081' $$,
  '23514', null, 'a delivery''s last error is short');

-- ---- Preferences ------------------------------------------------------------------------------

select throws_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'test', false) $$,
  '23514', null, 'the test notification has no setting');
select throws_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'summary', false) $$,
  '23514', null, 'the summary has no setting');
select throws_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'going_shopping', true) $$,
  '23505', null, 'one setting per type and person');


-- ---- Quiet periods (R8) -------------------------------------------------------------------------

create function pg_temp.add_quiet(start_day smallint, start_time time, end_day smallint, end_time time)
returns void language sql as $$
  insert into notifications.quiet_hours (house_id, member_id, start_day, start_time, end_day, end_time)
  values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082',
          start_day, start_time, end_day, end_time);
$$;

select lives_ok($$ select pg_temp.add_quiet(null, '22:00', null, '07:00') $$,
  'every day from a time to a time, across midnight');
select lives_ok($$ select pg_temp.add_quiet(5::smallint, '17:00', 6::smallint, '20:00') $$,
  'from a day and time to a day and time (Friday evening to Saturday evening)');
select lives_ok($$ select pg_temp.add_quiet(6::smallint, '22:00', 0::smallint, '08:00') $$,
  'a period may cross the week''s end');
select throws_ok($$ select pg_temp.add_quiet(5::smallint, '17:00', null, '20:00') $$,
  '23514', null, 'a period has both days or neither');
select throws_ok($$ select pg_temp.add_quiet(7::smallint, '17:00', 1::smallint, '20:00') $$,
  '23514', null, 'a day is 0 (Sunday) to 6');
select throws_ok($$ select pg_temp.add_quiet(null, '22:00', null, '22:00') $$,
  '23514', null, 'an every-day period has different start and end times');
select throws_ok($$ select pg_temp.add_quiet(3::smallint, '22:00', 3::smallint, '22:00') $$,
  '23514', null, 'a period can''t start and end at the same moment');
select lives_ok($$ select pg_temp.add_quiet(3::smallint, '22:00', 3::smallint, '21:00') $$,
  'a period may run the whole week round to just before its start');
select pg_temp.add_quiet(null, ('0' || n || ':00')::time, null, ('0' || n || ':30')::time)
  from generate_series(1, 6) n;
select is((select count(*)::int from notifications.quiet_hours
           where member_id = 'aaaaaaaa-0000-4000-8000-000000000082' and deleted_at is null), 10,
  'a person has 10 periods');
select throws_ok($$ select pg_temp.add_quiet(null, '12:00', null, '13:00') $$,
  '23514', 'A person has at most 10 quiet periods', 'an 11th period is refused');
update notifications.quiet_hours set deleted_at = now()
  where id = (select id from notifications.quiet_hours
              where member_id = 'aaaaaaaa-0000-4000-8000-000000000082' and start_time = '01:00');
select lives_ok($$ select pg_temp.add_quiet(null, '12:00', null, '13:00') $$,
  'after removing one, a new one may be added');
select throws_ok($$ update notifications.quiet_hours set deleted_at = null
                    where member_id = 'aaaaaaaa-0000-4000-8000-000000000082' and start_time = '01:00' $$,
  '23514', 'A person has at most 10 quiet periods', 'restoring an 11th period is refused');
select lives_ok($$ insert into notifications.quiet_hours (house_id, member_id, start_time, end_time)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', '13:00', '14:00') $$,
  'another person in the house has their own 10');

-- ---- Composite keys: nothing points into the other house (decision #61) -------------------

select throws_ok($$ insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
                    values ('11111111-0000-4000-8000-000000000081', 'bbbbbbbb-0000-4000-8000-000000000081',
                            'https://fcm.googleapis.com/fcm/send/cross', pg_temp.fake_p256dh(), pg_temp.fake_auth(), 'Android') $$,
  '23503', null, 'a device belongs to a member of its house');
select throws_ok($$ select pg_temp.add_notification('test', '/', '{}', null, null, 'bbbbbbbb-0000-4000-8000-000000000081') $$,
  '23503', null, 'a notification''s recipient is a member of its house');
select throws_ok($$ select pg_temp.add_notification('task_asked', '/', '{}', 'bbbbbbbb-0000-4000-8000-000000000081') $$,
  '23503', null, 'who caused a notification is a member of its house');
select throws_ok($$ insert into notifications.deliveries (house_id, member_id, queue_id, subscription_id)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081',
                            '6b000000-0000-4000-8000-000000000081', '5a000000-0000-4000-8000-000000000081') $$,
  '23503', null, 'a delivery''s notification is in its house');
select throws_ok($$ insert into notifications.deliveries (house_id, member_id, queue_id, subscription_id)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081',
                            '6a000000-0000-4000-8000-000000000081', '5b000000-0000-4000-8000-000000000081') $$,
  '23503', null, 'a delivery''s device is in its house');
select throws_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                    values ('11111111-0000-4000-8000-000000000081', 'bbbbbbbb-0000-4000-8000-000000000081', 'task_asked', false) $$,
  '23503', null, 'a setting belongs to a member of its house');
select throws_ok($$ insert into notifications.quiet_hours (house_id, member_id, start_time, end_time)
                    values ('11111111-0000-4000-8000-000000000081', 'bbbbbbbb-0000-4000-8000-000000000081', '22:00', '07:00') $$,
  '23503', null, 'a quiet period belongs to a member of its house');

-- ---- The setup step (research R12) ------------------------------------------------------------

select throws_ok($$ insert into identity.setup_steps (house_id, step)
                    values ('11111111-0000-4000-8000-000000000081', 'notifications') $$,
  '23514', null, 'the notifications step belongs to a member');
select lives_ok($$ insert into identity.setup_steps (house_id, step, member_id)
                   values ('11111111-0000-4000-8000-000000000081', 'notifications', 'aaaaaaaa-0000-4000-8000-000000000081') $$,
  'a member finishes their notifications step');

select is((select enabled_in_production from platform.release_switches where feature = 'notifications'), false,
  'the notifications switch exists and is off in production');

-- ---- Only the person (AC-7.1, AC-7.3) ------------------------------------------------------------

-- Adult A is in the same house as Admin A, whose rows are in every table.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000081", "email": "notif-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is_empty($$
  select 'notifications.push_subscriptions' from notifications.push_subscriptions where member_id = 'aaaaaaaa-0000-4000-8000-000000000081'
  union all select 'notifications.queue' from notifications.queue where member_id = 'aaaaaaaa-0000-4000-8000-000000000081'
  union all select 'notifications.deliveries' from notifications.deliveries where member_id = 'aaaaaaaa-0000-4000-8000-000000000081'
  union all select 'notifications.preferences' from notifications.preferences where member_id = 'aaaaaaaa-0000-4000-8000-000000000081'
  union all select 'notifications.quiet_hours' from notifications.quiet_hours where member_id = 'aaaaaaaa-0000-4000-8000-000000000081' $$,
  '008 AC-7.1 a member can''t read or change another member''s notifications rows in the same house: reads');

create temp table changed (t text, n int) on commit drop;
grant all on changed to authenticated;
with
  s as (update notifications.push_subscriptions set label = 'Mine' where member_id = 'aaaaaaaa-0000-4000-8000-000000000081' returning 1),
  q as (update notifications.queue set read_at = now() where member_id = 'aaaaaaaa-0000-4000-8000-000000000081' returning 1),
  d as (update notifications.deliveries set attempts = 1 where member_id = 'aaaaaaaa-0000-4000-8000-000000000081' returning 1),
  p as (update notifications.preferences set enabled = true where member_id = 'aaaaaaaa-0000-4000-8000-000000000081' returning 1),
  h as (update notifications.quiet_hours set deleted_at = now() where member_id = 'aaaaaaaa-0000-4000-8000-000000000081' returning 1)
insert into changed
  select 'push_subscriptions', count(*) from s union all select 'queue', count(*) from q
  union all select 'deliveries', count(*) from d union all select 'preferences', count(*) from p
  union all select 'quiet_hours', count(*) from h;
select is((select sum(n)::int from changed), 0,
  '008 AC-7.1 a member can''t read or change another member''s notifications rows in the same house: changes and soft deletes');

select throws_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'task_asked', false) $$,
  '42501', null, '008 AC-7.1 a member can''t read or change another member''s notifications rows in the same house: adding');
select throws_ok($$ insert into notifications.quiet_hours (house_id, member_id, start_time, end_time)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', '08:00', '09:00') $$,
  '42501', null, 'a member can''t add a quiet period for someone else');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, link)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'test', '/') $$,
  '42501', null, 'a member can''t add a notification for someone else');
select throws_ok($$ insert into identity.setup_steps (house_id, step, member_id)
                    values ('11111111-0000-4000-8000-000000000081', 'notifications', 'aaaaaaaa-0000-4000-8000-000000000081') $$,
  '42501', null, 'a member can''t finish someone else''s notifications step');

-- Their own rows work as usual.
select lives_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000082', 'task_comment', false) $$,
  'a member turns a type off for themself');
select is((select count(*)::int from notifications.queue where member_id = 'aaaaaaaa-0000-4000-8000-000000000082'), 3,
  'a member reads their own notifications');
select lives_ok($$ insert into identity.setup_steps (house_id, step, member_id)
                   values ('11111111-0000-4000-8000-000000000081', 'notifications', 'aaaaaaaa-0000-4000-8000-000000000082') $$,
  'a member finishes their own notifications step');

-- Writing for someone else (T003): only through the module's functions,
-- only in their own house, and only as themself.
select is(notifications.add_notification('aaaaaaaa-0000-4000-8000-000000000081', 'task_asked',
            'aaaaaaaa-0000-4000-8000-000000000082', 'task', '6a000000', '{"title": "Fix the sink"}',
            '/tasks/6a000000', '{accept,decline}', null, now()), true,
  'a member notifies another member of their house through add_notification');
select is(notifications.add_notification('aaaaaaaa-0000-4000-8000-000000000081', 'task_unassigned_soon',
            null, 'task', '6a000000', '{}', '/tasks/6a000000', '{take}', 'task:6a:unassigned-soon', now()), true,
  'a notification with a once-only key is added once');
select is(notifications.add_notification('aaaaaaaa-0000-4000-8000-000000000081', 'task_unassigned_soon',
            null, 'task', '6a000000', '{}', '/tasks/6a000000', '{take}', 'task:6a:unassigned-soon', now()), false,
  'the same once-only key adds nothing the second time');
select throws_ok($$ select notifications.add_notification('bbbbbbbb-0000-4000-8000-000000000081', 'test',
                    null, null, null, '{}', '/', '{}', null, now()) $$,
  '42501', 'Only a member of the house can notify its members',
  'a member can''t notify another house''s member');
select throws_ok($$ select notifications.add_notification('aaaaaaaa-0000-4000-8000-000000000081', 'task_asked',
                    'aaaaaaaa-0000-4000-8000-000000000083', null, null, '{}', '/', '{}', null, now()) $$,
  '42501', 'A person notifies others only as themself',
  'a member can''t notify in someone else''s name');
select is(notifications.add_notification('aaaaaaaa-0000-4000-8000-000000000083', 'test',
            null, null, null, '{}', '/', '{}', null, now()), false,
  'a kid is never notified');
select set_eq($$ select member_id, types_off, periods ->> 0 is not null from notifications.delivery_settings(
                   array['aaaaaaaa-0000-4000-8000-000000000081', 'bbbbbbbb-0000-4000-8000-000000000081']::uuid[]) $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000081'::uuid, '{going_shopping}'::text[], true) $$,
  'a member reads the delivery settings of their own house only');
select is(notifications.withdraw_notifications('task', '6a000000', '{task_asked,task_unassigned_soon}'), 2,
  'a member withdraws unsent notifications about a subject, whoever they are for');
select is(notifications.withdraw_notifications('task', '6a000000', '{task_asked}'), 0,
  'withdrawing again changes nothing');

-- The audit log: Adult A sees their own setting's history, not Admin A's,
-- and still sees the house's other history.
select ok(exists (select 1 from platform.audit_log
                  where table_name = 'notifications.preferences' and after ->> 'member_id' = 'aaaaaaaa-0000-4000-8000-000000000082'),
  '008 AC-7.3 a notifications change is in the audit log, readable only by its member: their own');
update notifications.preferences set enabled = true where member_id = 'aaaaaaaa-0000-4000-8000-000000000082';
select ok(exists (select 1 from platform.audit_log
                  where table_name = 'notifications.preferences' and action = 'update'
                    and row_id = (select id from notifications.preferences where member_id = 'aaaaaaaa-0000-4000-8000-000000000082')),
  'a member reads the history of their own change, which holds only what changed');
select is_empty($$ select 1 from platform.audit_log
                   where table_name like 'notifications.%'
                     and row_id in ('5a000000-0000-4000-8000-000000000081', '6a000000-0000-4000-8000-000000000081',
                                    '7a000000-0000-4000-8000-000000000081', '8a000000-0000-4000-8000-000000000081',
                                    '9a000000-0000-4000-8000-000000000081') $$,
  '008 AC-7.3 a notifications change is in the audit log, readable only by its member: not another member''s');
select ok(exists (select 1 from platform.audit_log where table_name = 'identity.members'
                  and row_id = 'aaaaaaaa-0000-4000-8000-000000000081'),
  'members still read the rest of their house''s history');

reset role;

-- Admin A, as themself, reads their own rows and their history.
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000081", "email": "notif-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from notifications.push_subscriptions), 1,
  'a member reads their own devices');
select ok(exists (select 1 from platform.audit_log where row_id = '8a000000-0000-4000-8000-000000000081'),
  'a member reads the history of their own settings');
select is_empty($$ select 1 from notifications.queue where house_id = '22222222-0000-4000-8000-000000000082' $$,
  'a member reads nothing of another house''s notifications');
reset role;

-- A job (the service role) notifies and withdraws in any house.
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select is(notifications.add_notification('bbbbbbbb-0000-4000-8000-000000000081', 'test',
            null, null, null, '{}', '/', '{}', null, now()), true,
  'a job notifies a member of any house');
select is((select count(*)::int from notifications.delivery_settings(array['bbbbbbbb-0000-4000-8000-000000000081']::uuid[])), 1,
  'a job reads any member''s delivery settings');
reset role;
select is((select count(*)::int from notifications.queue
           where subject_id = '6a000000' and withdrawn_at is not null), 2,
  'the withdrawn notifications stay, marked withdrawn');

-- Spec 009, T007: budget alerts are a type with a setting (migration 0032).
select lives_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'budget_alert', false) $$,
  'budget alerts can be turned off');
select lives_ok($$ insert into notifications.queue (house_id, member_id, type, link, params)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'budget_alert',
                           '/money?month=2027-03', '{"threshold": 80}') $$,
  'a budget alert can be queued');

-- Spec 010, T015: "Renewal coming up", with its snooze buttons (migration 0037).
select lives_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'renewal_coming_up', false) $$,
  'renewals can be turned off');
select lives_ok($$ insert into notifications.queue (house_id, member_id, type, link, params, actions)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'renewal_coming_up',
                           '/tasks/6a000000-0000-4000-8000-000000000099', '{"name": "Car insurance"}',
                           array['take', 'snooze_day', 'snooze_week']) $$,
  'a renewal notification can be queued with I''ll take it and both snoozes');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, link, actions)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'renewal_coming_up',
                            '/', array['snooze_month']) $$,
  '23514', null, 'an unknown button is still refused');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, link, actions)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'renewal_coming_up',
                            '/', array['take', 'snooze_day', 'snooze_week', 'done']) $$,
  '23514', null, 'still at most three buttons');

-- Spec 011, T010: "Google Sheets export", about a spreadsheet (migration 0041).
select lives_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'sheets_export_failed', false) $$,
  '011 AC-4.4 Google Sheets export can be turned off');
select lives_ok($$ insert into notifications.queue (house_id, member_id, type, subject_type, subject_id, link)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'sheets_export_failed',
                           'spreadsheet', '3a000000-0000-4000-8000-000000000099', '/money/export') $$,
  'a failed Google Sheets copy can be queued, about its spreadsheet');
select throws_ok($$ insert into notifications.queue (house_id, member_id, type, subject_type, subject_id, link)
                    values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'sheets_export_failed',
                            'document', '3a000000-0000-4000-8000-000000000099', '/money/export') $$,
  '23514', null, 'an unknown subject is still refused');

-- Spec 013, T010: "Google Calendar", about a calendar connection (migration 0047).
select lives_ok($$ insert into notifications.preferences (house_id, member_id, type, enabled)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'calendar_sync_stopped', false) $$,
  '013 AC-5.5 Google Calendar can be turned off');
select lives_ok($$ insert into notifications.queue (house_id, member_id, type, subject_type, subject_id, link)
                   values ('11111111-0000-4000-8000-000000000081', 'aaaaaaaa-0000-4000-8000-000000000081', 'calendar_sync_stopped',
                           'calendar', '3a000000-0000-4000-8000-000000000098', '/profile/google-calendar') $$,
  'a stopped Google Calendar can be queued, about its connection');

select * from finish();
rollback;
