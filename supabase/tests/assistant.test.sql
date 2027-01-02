-- Spec 016, T003: the assistant schema's rules (specs/016-telegram-assistant/data-model.md;
-- research R6 to R9, R12). Rows are this test's own, so it passes with or
-- without the seed data.
begin;
select plan(51);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000161', 'bot-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000161', 'bot-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000161', 'bot-admin-b@example.com');
insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000161', 'Bot House A'),
  ('22222222-0000-4000-8000-000000000162', 'Bot House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000161', '11111111-0000-4000-8000-000000000161',
   'a0000000-0000-4000-8000-000000000161', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000162', '11111111-0000-4000-8000-000000000161',
   'b0000000-0000-4000-8000-000000000161', 'Adult A', 2, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000161', '22222222-0000-4000-8000-000000000162',
   'd0000000-0000-4000-8000-000000000161', 'Admin B', 4, 'admin');

-- Signs in as someone, the way the app does.
create function pg_temp.sign_in(who uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- ---- Turning it on --------------------------------------------------------------------------

select pg_temp.sign_in('b0000000-0000-4000-8000-000000000161');
select throws_ok($$ insert into assistant.house_settings (house_id, is_on) values ('11111111-0000-4000-8000-000000000161', true) $$,
  '42501', null, 'an adult who is no admin can''t turn it on');
reset role;
select pg_temp.sign_in('a0000000-0000-4000-8000-000000000161');
select throws_ok($$ insert into assistant.house_settings (house_id, is_on) values ('22222222-0000-4000-8000-000000000162', true) $$,
  '42501', null, 'an admin can''t turn it on for another house');
select lives_ok($$ insert into assistant.house_settings (house_id, is_on) values ('11111111-0000-4000-8000-000000000161', true) $$,
  'an admin can turn it on');
reset role;
insert into assistant.house_settings (house_id, is_on) values ('22222222-0000-4000-8000-000000000162', true);

-- ---- Connecting -------------------------------------------------------------------------------

insert into assistant.connect_links (house_id, member_id, code_hash) values
  ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', repeat('a1', 32)),
  ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000162', repeat('a2', 32)),
  ('22222222-0000-4000-8000-000000000162', 'bbbbbbbb-0000-4000-8000-000000000161', repeat('b1', 32));
insert into assistant.connect_links (house_id, member_id, code_hash, expires_at) values
  ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', repeat('a9', 32), now());

select throws_ok($$ insert into assistant.connect_links (house_id, member_id, code_hash) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 'the code itself') $$,
  '23514', null, 'only a hash of the code is kept');
select throws_ok($$ insert into assistant.connect_links (house_id, member_id, code_hash, expires_at) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', repeat('a8', 32), now() + interval '11 minutes') $$,
  '23514', null, 'a link lives 10 minutes at most');
select throws_ok($$ insert into assistant.connect_links (house_id, member_id, code_hash) values
    ('11111111-0000-4000-8000-000000000161', 'bbbbbbbb-0000-4000-8000-000000000161', repeat('a7', 32)) $$,
  '23503', null, 'a link belongs to a member of its house');

set local role anon;
select results_eq($$ select result from assistant.use_connect_link(repeat('a9', 32), 161001, '@a') $$,
  array['expired'], 'an old link connects nobody');
select results_eq($$ select result from assistant.use_connect_link(repeat('ff', 32), 161001, '@a') $$,
  array['expired'], 'a made-up code connects nobody');
select results_eq($$ select result, email from assistant.use_connect_link(repeat('a1', 32), 161001, '@a') $$,
  $$ values ('linked', 'bot-admin-a@example.com') $$, 'a good one connects its member');
select results_eq($$ select result from assistant.use_connect_link(repeat('a1', 32), 161002, '@x') $$,
  array['expired'], 'it works once');
select results_eq($$ select result, user_id from assistant.use_connect_link(repeat('b1', 32), 161001, '@a') $$,
  $$ values ('taken', null::uuid) $$, 'an account that is someone else''s stays theirs, and it isn''t said whose');
select results_eq($$ select result from assistant.use_connect_link(repeat('a2', 32), 161003, '@c') $$,
  array['linked'], 'another adult connects another account');
select results_eq($$ select state, user_id from assistant.sender_of(161001) $$,
  $$ values ('linked', 'a0000000-0000-4000-8000-000000000161'::uuid) $$, 'the sender is the link''s member');
select results_eq($$ select state, user_id from assistant.sender_of(999) $$,
  $$ values ('unknown', null::uuid) $$, 'an account without a link is nobody');
select throws_ok($$ select * from assistant.telegram_links $$, '42501', null, 'a visitor can''t read the links');
select throws_ok($$ select * from assistant.messages $$, '42501', null, 'a visitor can''t read the messages');
select throws_ok($$ select assistant.disconnect() $$, '42501', null, 'a visitor can''t end a link');
reset role;

select throws_ok($$ insert into assistant.telegram_links (house_id, member_id, telegram_user_id, telegram_name) values
    ('22222222-0000-4000-8000-000000000162', 'bbbbbbbb-0000-4000-8000-000000000161', 161001, '@a') $$,
  '23505', null, 'an account has one live link in all houses');
select throws_ok($$ insert into assistant.telegram_links (house_id, member_id, telegram_user_id, telegram_name) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 161009, '@a') $$,
  '23505', null, 'a member has one live link');
select is((select created_by from assistant.telegram_links where telegram_user_id = 161001),
  'aaaaaaaa-0000-4000-8000-000000000161'::uuid, 'the link is the member''s own doing');

update assistant.house_settings set is_on = false where house_id = '11111111-0000-4000-8000-000000000161';
select results_eq($$ select state, user_id from assistant.sender_of(161001) $$,
  $$ values ('off', null::uuid) $$, 'turned off: no login comes out');
update assistant.house_settings set is_on = true where house_id = '11111111-0000-4000-8000-000000000161';
select results_eq($$ select state from assistant.sender_of(161001) $$, array['linked'], 'on again: the link is back');

-- ---- What a person can do and see ------------------------------------------------------------------

select pg_temp.sign_in('a0000000-0000-4000-8000-000000000161');
select is((select count(*)::int from assistant.telegram_links), 1, 'an admin sees only their own link');
select throws_ok($$ insert into assistant.telegram_links (house_id, member_id, telegram_user_id, telegram_name) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 161010, '@a') $$,
  '42501', null, 'nobody links an account but by pressing Start in it');
select throws_ok($$ update assistant.telegram_links set telegram_user_id = 161010 $$,
  '42501', null, 'nor changes a link');
select throws_ok($$ insert into assistant.messages (house_id, member_id, chat_id, message_id) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000162', 1, 1) $$,
  '42501', null, 'nobody writes as another adult of the house');
select lives_ok($$ insert into assistant.messages (id, house_id, member_id, chat_id, message_id) values
    ('1a000000-0000-4000-8000-000000000161', '11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 161001, 1),
    ('1a000000-0000-4000-8000-000000000162', '11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 161001, 2),
    ('1a000000-0000-4000-8000-000000000163', '11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 161001, 3) $$,
  'a person''s own messages are kept');
select throws_ok($$ insert into assistant.messages (house_id, member_id, chat_id, message_id) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161', 161001, 1) $$,
  '23505', null, 'a message is handled once');
select throws_ok($$ update assistant.messages set state = 'saved' where id = '1a000000-0000-4000-8000-000000000161' $$,
  '23514', null, 'a handled message says how it ended');
select throws_ok($$ update assistant.messages set state = 'saved', outcome = 'nothing', notes = '{"Milk, 2 breads!"}'
                    where id = '1a000000-0000-4000-8000-000000000161' $$,
  '23514', null, 'notes are codes, never what someone wrote');
select lives_ok($$ update assistant.messages set state = 'saved', outcome = 'nothing', notes = '{cannot_event,late}'
                   where id = '1a000000-0000-4000-8000-000000000161' $$, 'codes are fine');

select lives_ok($$ insert into assistant.message_results (house_id, message_id, position, kind, record_id) values
    ('11111111-0000-4000-8000-000000000161', '1a000000-0000-4000-8000-000000000161', 0, 'task', gen_random_uuid()) $$,
  'a message''s results are its writer''s');
select throws_ok($$ insert into assistant.message_results (house_id, message_id, position, kind, record_id, previous_quantity) values
    ('11111111-0000-4000-8000-000000000161', '1a000000-0000-4000-8000-000000000161', 1, 'task', gen_random_uuid(), '2') $$,
  '23514', null, 'only an item has an earlier quantity');

-- ---- The daily limits ---------------------------------------------------------------------------------

select is(assistant.count_reading('1a000000-0000-4000-8000-000000000161', now() - interval '1 hour', 2, 9), true, 'the first is allowed');
select is(assistant.count_reading('1a000000-0000-4000-8000-000000000161', now() - interval '1 hour', 1, 1), true, 'and counted once, however often it''s asked');
select is(assistant.count_reading('1a000000-0000-4000-8000-000000000162', now() - interval '1 hour', 2, 1), false, 'the house''s limit counts');
select is(assistant.count_reading('1a000000-0000-4000-8000-000000000162', now() - interval '1 hour', 2, 9), true, 'the second is allowed');
select is(assistant.count_reading('1a000000-0000-4000-8000-000000000163', now() - interval '1 hour', 2, 9), false, 'the third isn''t');

-- ---- The open question ------------------------------------------------------------------------------------

select lives_ok($$ insert into assistant.open_questions (id, house_id, member_id, message_id, asks_for, waiting) values
    ('3a000000-0000-4000-8000-000000000161', '11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161',
     '1a000000-0000-4000-8000-000000000161', 'amount', '[{"words":"Plumber"}]') $$, 'a question waits');
select throws_ok($$ insert into assistant.open_questions (house_id, member_id, message_id, asks_for, waiting) values
    ('11111111-0000-4000-8000-000000000161', 'aaaaaaaa-0000-4000-8000-000000000161',
     '1a000000-0000-4000-8000-000000000162', 'time', '[]') $$, '23505', null, 'one at a time');
select throws_ok($$ update assistant.open_questions set closed_at = now() $$, '23514', null, 'a closed one is emptied');
select throws_ok($$ update assistant.open_questions set expires_at = now() + interval '61 minutes' $$,
  '23514', null, 'nothing waits an hour');
reset role;
select is((select count(*)::int from platform.audit_log
           where table_name = 'assistant.open_questions' and (before::text || after::text) like '%Plumber%'), 0,
  'its words aren''t in the history');

select pg_temp.sign_in('b0000000-0000-4000-8000-000000000161');
select is((select count(*)::int from assistant.messages) + (select count(*)::int from assistant.message_results)
          + (select count(*)::int from assistant.open_questions), 0, 'another adult sees none of it');
select throws_ok($$ select assistant.count_reading('1a000000-0000-4000-8000-000000000163', now(), 9, 9) $$,
  '42501', null, 'nor counts it');
select is((select count(*)::int from platform.audit_log
           where table_name in ('assistant.messages', 'assistant.message_results', 'assistant.open_questions')), 0,
  'nor sees it in the history');
reset role;

-- ---- Forgetting, and the end of a link ----------------------------------------------------------------------

select assistant.forget_expired();
select isnt((select waiting from assistant.open_questions where id = '3a000000-0000-4000-8000-000000000161'), null,
  'a question that isn''t old is left alone');
update assistant.open_questions set expires_at = now() where id = '3a000000-0000-4000-8000-000000000161';
select assistant.forget_expired();
select is((select waiting from assistant.open_questions where id = '3a000000-0000-4000-8000-000000000161'), null,
  'an old one is emptied');
select is((select command from cron.job where jobname = 'assistant-forget'), 'select assistant.forget_expired()',
  'the schedule stays inside the database: it never calls the app');

select pg_temp.sign_in('a0000000-0000-4000-8000-000000000161');
select assistant.release_member('aaaaaaaa-0000-4000-8000-000000000162');
reset role;
select results_eq($$ select state from assistant.sender_of(161003) $$, array['unknown'], 'an admin''s removal ends the link');
select is((select enabled_in_production from platform.release_switches where feature = 'assistant'), false,
  'the release switch starts off');

select * from finish();
rollback;
