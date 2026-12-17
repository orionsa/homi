-- Spec 008, T006: one browser used by two accounts (migration 0023,
-- notifications.take_over_device). Rows are this test's own.
begin;
select plan(6);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000091', 'devices-a@example.com'),
  ('b0000000-0000-4000-8000-000000000091', 'devices-b@example.com');
insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000091', 'Devices House');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000091', '11111111-0000-4000-8000-000000000091',
   'a0000000-0000-4000-8000-000000000091', 'Adult A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000092', '11111111-0000-4000-8000-000000000091',
   'b0000000-0000-4000-8000-000000000091', 'Adult B', 2, 'adult');

-- Keys made up at run time (the secret scan), checked only for their shape.
create temp table shared_keys as
  select 'B' || substr(md5(random()::text) || md5(random()::text) || md5(random()::text), 1, 86) as p256dh,
         substr(md5(random()::text), 1, 22) as auth;
grant select on shared_keys to authenticated;

insert into notifications.push_subscriptions (id, house_id, member_id, endpoint, p256dh, auth, label)
select '5a000000-0000-4000-8000-000000000091', '11111111-0000-4000-8000-000000000091',
       'aaaaaaaa-0000-4000-8000-000000000091', 'https://fcm.googleapis.com/fcm/send/shared-browser',
       p256dh, auth, 'Android'
from shared_keys;

-- Adult B on the same browser.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000091", "email": "devices-b@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is_empty($$ select 1 from notifications.push_subscriptions $$,
  'another member''s device isn''t visible');
select is(notifications.take_over_device('https://fcm.googleapis.com/fcm/send/shared-browser',
            'B' || repeat('x', 86), (select auth from shared_keys)), 0,
  'the address without the browser''s keys turns nothing off');
select is(notifications.take_over_device('https://fcm.googleapis.com/fcm/send/other-browser',
            (select p256dh from shared_keys), (select auth from shared_keys)), 0,
  'another address turns nothing off');
select is(notifications.take_over_device('https://fcm.googleapis.com/fcm/send/shared-browser',
            (select p256dh from shared_keys), (select auth from shared_keys)), 1,
  'the same browser''s subscription takes the device over');
reset role;

select isnt((select deleted_at from notifications.push_subscriptions
             where id = '5a000000-0000-4000-8000-000000000091'), null,
  'the other member''s device is turned off, not removed');

-- Signed out: refused.
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select notifications.take_over_device('https://fcm.googleapis.com/fcm/send/x', 'B', 'a') $$,
  '42501', null, 'someone signed out can''t take a device over');
reset role;

select * from finish();
rollback;
