-- Spec 013, T001: the calendar tables' rules (specs/013-calendar-sync/data-model.md;
-- research R2, R9, R10). Rows are this test's own, so it passes with or
-- without the seed data.
begin;
select no_plan();

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000131', 'calendar-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000131', 'calendar-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000131', 'calendar-admin-b@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000131', 'Calendar House A'),
  ('22222222-0000-4000-8000-000000000132', 'Calendar House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000131', '11111111-0000-4000-8000-000000000131',
   'a0000000-0000-4000-8000-000000000131', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000132', '11111111-0000-4000-8000-000000000131',
   'b0000000-0000-4000-8000-000000000131', 'Adult A', 2, 'adult'),
  ('aaaaaaaa-0000-4000-8000-000000000133', '11111111-0000-4000-8000-000000000131',
   null, 'Kid A', 3, 'kid'),
  ('bbbbbbbb-0000-4000-8000-000000000131', '22222222-0000-4000-8000-000000000132',
   'd0000000-0000-4000-8000-000000000131', 'Admin B', 4, 'admin');

-- Made-up encrypted tokens, 64 bytes each: only their size is checked here.
create function pg_temp.sealed(fill text) returns bytea language sql immutable as $$
  select decode(repeat(fill, 64), 'hex');
$$;
-- Signs in as one of the three logins above.
create function pg_temp.sign_in(login uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', login, 'role', 'authenticated')::text, true);
end;
$$;
-- What the app does to connect: ask which connection, then save its token.
create function pg_temp.connect(email text, fill text) returns uuid language plpgsql as $$
declare
  connection uuid := google.calendar_connection_for(email);
begin
  perform google.connect_calendar(connection, email, pg_temp.sealed(fill));
  return connection;
end;
$$;

-- Admin A and Admin B are connected, with a calendar, a token and an entry each.
insert into google.calendar_connections (id, house_id, member_id, google_email, syncs_from, calendar_id) values
  ('1a000000-0000-4000-8000-000000000131', '11111111-0000-4000-8000-000000000131', 'aaaaaaaa-0000-4000-8000-000000000131',
   'admin.a.calendar@example.com', '2027-01-01', 'made-up-a@group.calendar.google.com'),
  ('1b000000-0000-4000-8000-000000000131', '22222222-0000-4000-8000-000000000132', 'bbbbbbbb-0000-4000-8000-000000000131',
   'admin.b.calendar@example.com', '2027-01-01', 'made-up-b@group.calendar.google.com');
insert into google.calendar_tokens (id, house_id, connection_id, secret) values
  ('2a000000-0000-4000-8000-000000000131', '11111111-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131', pg_temp.sealed('a1')),
  ('2b000000-0000-4000-8000-000000000131', '22222222-0000-4000-8000-000000000132', '1b000000-0000-4000-8000-000000000131', pg_temp.sealed('b1'));
insert into google.calendar_entries (id, house_id, member_id, connection_id, source_type, source_id, google_event_id, last_day) values
  ('3a000000-0000-4000-8000-000000000131', '11111111-0000-4000-8000-000000000131', 'aaaaaaaa-0000-4000-8000-000000000131',
   '1a000000-0000-4000-8000-000000000131', 'task', '5a000000-0000-4000-8000-000000000131', repeat('a1', 16), '2027-01-05'),
  ('3b000000-0000-4000-8000-000000000131', '22222222-0000-4000-8000-000000000132', 'bbbbbbbb-0000-4000-8000-000000000131',
   '1b000000-0000-4000-8000-000000000131', 'event', '5b000000-0000-4000-8000-000000000131', repeat('b1', 16), '2027-01-05');

-- ---- Connections ------------------------------------------------------------------------------

-- Every bad change to Admin A's connection is refused by a check.
create function pg_temp.refuses_change(change text, why text) returns text language sql as $$
  select throws_ok(
    format('update google.calendar_connections set %s where id = ''1a000000-0000-4000-8000-000000000131''', change),
    '23514', null, why);
$$;

select pg_temp.refuses_change($$google_email = 'not an address'$$, 'the Google account is an email address');
select pg_temp.refuses_change($$calendar_id = 'has spaces / and more'$$, 'a calendar''s id has no spaces or slashes');
select pg_temp.refuses_change($$synced_fingerprint = ''$$, 'a fingerprint isn''t empty');
select pg_temp.refuses_change($$last_error = 'The caller does not have permission'$$,
  'a failure keeps a short code, never Google''s own text');
select pg_temp.refuses_change($$told_at = now()$$, 'nobody is told while nothing fails');
select pg_temp.refuses_change($$ended_at = now()$$, 'an ended connection says why');
select pg_temp.refuses_change($$ended_reason = 'left'$$, 'an active connection has no reason to have ended');
select pg_temp.refuses_change($$ended_at = now(), ended_reason = 'bored'$$, 'a connection ends for one of the known reasons');
select pg_temp.refuses_change($$removal = 'done'$$, 'an active connection''s calendar isn''t removed');
select pg_temp.refuses_change($$ended_at = now(), ended_reason = 'left', removal = 'maybe'$$, 'a removal is pending, done or given up');
select pg_temp.refuses_change($$ended_at = now(), ended_reason = 'left', removal = 'pending'$$, 'a pending removal has a last moment');
select pg_temp.refuses_change($$ended_at = now(), ended_reason = 'left', removal = 'done', removal_until = now()$$,
  'a finished removal has no last moment');
select pg_temp.refuses_change($$ended_at = now(), ended_reason = 'access_lost', removal = 'done'$$,
  'without the access there is nothing to remove');
select pg_temp.refuses_change($$ended_at = now(), ended_reason = 'calendar_gone', removal = 'done'$$,
  'a deleted calendar isn''t removed again');
select pg_temp.refuses_change($$erase_when_removed = true$$, 'only a connection with a removal waits to be erased');

select throws_ok($$ insert into google.calendar_connections (house_id, member_id, google_email, syncs_from)
                    values ('11111111-0000-4000-8000-000000000131', 'aaaaaaaa-0000-4000-8000-000000000131', 'x@example.com', '2027-01-01') $$,
  '23505', null, 'an adult has one active calendar connection');
select throws_ok($$ insert into google.calendar_connections (house_id, member_id, google_email, syncs_from, ended_at, ended_reason)
                    values ('11111111-0000-4000-8000-000000000131', 'bbbbbbbb-0000-4000-8000-000000000131', 'x@example.com', '2027-01-01', now(), 'left') $$,
  '23503', null, 'a connection belongs to a member of its house');

-- ---- Tokens -------------------------------------------------------------------------------------

select throws_ok($$ insert into google.calendar_tokens (house_id, connection_id, secret)
                    values ('11111111-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131', pg_temp.sealed('a2')) $$,
  '23505', null, 'a connection has one token row');
insert into google.calendar_connections (id, house_id, member_id, google_email, syncs_from, ended_at, ended_reason) values
  ('1b000000-0000-4000-8000-000000000132', '22222222-0000-4000-8000-000000000132', 'bbbbbbbb-0000-4000-8000-000000000131',
   'admin.b.old@example.com', '2026-12-01', now(), 'disconnected');
select throws_ok($$ insert into google.calendar_tokens (house_id, connection_id, secret)
                    values ('11111111-0000-4000-8000-000000000131', '1b000000-0000-4000-8000-000000000132', pg_temp.sealed('a2')) $$,
  '23503', null, 'a token''s connection is in its house');
select throws_ok($$ update google.calendar_tokens set secret = '\x01' where id = '2a000000-0000-4000-8000-000000000131' $$,
  '23514', null, 'a secret too short to be an encrypted one is refused');
select throws_ok($$ update google.calendar_tokens set secret = null where id = '2a000000-0000-4000-8000-000000000131' $$,
  '23514', null, 'an emptied token says when');
select throws_ok($$ update google.calendar_tokens set cleared_at = now() where id = '2a000000-0000-4000-8000-000000000131' $$,
  '23514', null, 'a token that is still there wasn''t emptied');

-- ---- Entries --------------------------------------------------------------------------------------

create function pg_temp.add_entry(member uuid, connection uuid, kind text default 'task',
                                  source uuid default '5a000000-0000-4000-8000-000000000131',
                                  event_id text default repeat('c3', 16), hash text default null)
returns void language sql as $$
  insert into google.calendar_entries
    (house_id, member_id, connection_id, source_type, source_id, google_event_id, last_day, sent_hash)
  values ('11111111-0000-4000-8000-000000000131', member, connection, kind, source, event_id, '2027-01-05', hash);
$$;

select throws_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131') $$,
  '23505', null, 'a thing has one live entry in a calendar');
select lives_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131', kind => 'event') $$,
  'an event with the same id is another thing');
select throws_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131', kind => 'bill') $$,
  '23514', null, 'an entry is a task or an event');
select throws_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131', source => gen_random_uuid(), event_id => 'XYZ') $$,
  '23514', null, 'an entry''s id at Google is 32 characters of 0-9 and a-f');
select throws_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131', source => gen_random_uuid(), hash => 'Dentist') $$,
  '23514', null, 'an entry keeps a hash of what was sent, never the text');
select throws_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000132', '1a000000-0000-4000-8000-000000000131', source => gen_random_uuid()) $$,
  '23503', null, 'an entry''s connection is its own adult''s, not another''s in the house');
select throws_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1b000000-0000-4000-8000-000000000131', source => gen_random_uuid()) $$,
  '23503', null, 'an entry''s connection is in its house');
update google.calendar_entries set deleted_at = now() where id = '3a000000-0000-4000-8000-000000000131';
select lives_ok($$ select pg_temp.add_entry('aaaaaaaa-0000-4000-8000-000000000131', '1a000000-0000-4000-8000-000000000131') $$,
  'a removed entry frees its place');

-- ---- Nothing is deleted for good -----------------------------------------------------------------

select throws_ok($$ delete from google.calendar_connections where id = '1a000000-0000-4000-8000-000000000131' $$,
  '42501', null, 'a connection is never deleted for good');
select throws_ok($$ delete from google.calendar_tokens where id = '2a000000-0000-4000-8000-000000000131' $$,
  '42501', null, 'a token row is never deleted for good');
select throws_ok($$ delete from google.calendar_entries where id = '3a000000-0000-4000-8000-000000000131' $$,
  '42501', null, 'an entry is never deleted for good');

select is((select enabled_in_production from platform.release_switches where feature = 'calendar'), false,
  'the calendar switch exists and is off in production');

-- ---- Only the person, and only through the functions --------------------------------------------------

-- Adult A is in the same house as Admin A.
select pg_temp.sign_in('b0000000-0000-4000-8000-000000000131');
set local role authenticated;

select is_empty($$ select id from google.calendar_connections union all select id from google.calendar_entries $$,
  'an adult can''t read another adult''s connection or entries, in the same house or another');
select throws_ok($$ insert into google.calendar_connections (house_id, member_id, google_email, syncs_from)
                    values ('11111111-0000-4000-8000-000000000131', 'aaaaaaaa-0000-4000-8000-000000000132', 'x@example.com', '2027-01-01') $$,
  '42501', null, 'an adult can''t write a connection directly, not even their own');
select throws_ok($$ update google.calendar_connections set calendar_id = 'another' $$,
  '42501', null, 'an adult can''t change a connection directly');
select throws_ok($$ update google.calendar_entries set deleted_at = now() $$,
  '42501', null, 'an adult can''t change an entry directly');
select throws_ok($$ select secret from google.calendar_tokens $$, '42501', null,
  '013 AC-6.7 the signed-in role can''t read the calendar''s token table, and the audit log holds [secret]: reading');
select throws_ok($$ update google.calendar_tokens set secret = null, cleared_at = now() $$, '42501', null,
  '013 AC-6.7 the signed-in role can''t write the calendar''s token table');
select throws_ok($$ select google.end_calendar('aaaaaaaa-0000-4000-8000-000000000131', 'left') $$,
  '42501', null, 'the step that ends any member''s connection isn''t for signed-in people');
select throws_ok($$ select google.lock_calendar('aaaaaaaa-0000-4000-8000-000000000131') $$,
  '42501', null, 'nor is its lock');
select throws_ok($$ select google.my_turn_to_connect() $$,
  '42501', null, 'nor is taking a turn');
select is_empty($$ select 1 from platform.audit_log
                   where table_name like 'google.calendar%' $$,
  'an adult can''t read another adult''s calendar history');

-- ---- Connecting (research R2) --------------------------------------------------------------------------

select throws_ok($$ select google.connect_calendar(gen_random_uuid(), 'x@example.com', null) $$,
  '23514', null, 'a connection needs its token');
select throws_ok($$ select pg_temp.connect('not an address', 'c1') $$,
  '23514', null, 'connecting checks the address');
select lives_ok($$ select pg_temp.connect('adult.a@example.com', 'c1') $$, 'an adult connects their own calendar');
select results_eq($$ select google_email, syncs_from, calendar_id, ended_at from google.calendar_connections $$,
  $$ values ('adult.a@example.com', (now() at time zone 'Asia/Jerusalem')::date, null::text, null::timestamptz) $$,
  'the connection is theirs, and syncs from today in the house');
select ok(exists (select 1 from platform.audit_log where table_name = 'google.calendar_connections'),
  'an adult reads the history of their own connection');
select is_empty($$ select 1 from platform.audit_log where table_name = 'google.calendar_tokens' $$,
  'but not their token''s');
reset role;

-- A first sync made the calendar, and is failing now.
update google.calendar_connections
  set calendar_id = 'made-up-adult-a', failing_since = now(), told_at = now(), last_error = 'timeout'
  where google_email = 'adult.a@example.com';
create temp table first_connection as
  select id from google.calendar_connections where google_email = 'adult.a@example.com';
grant select on first_connection to authenticated;

set local role authenticated;
select is(google.calendar_connection_for('Adult.A@example.com'), (select id from first_connection),
  'the same account again is the same connection, whatever its capitals');
select throws_ok($$ select google.connect_calendar(gen_random_uuid(), 'adult.a@example.com', pg_temp.sealed('c2')) $$,
  '42501', null, 'the same account''s new token is only for the connection it has');
select lives_ok($$ select pg_temp.connect('adult.a@example.com', 'c2') $$, 'connecting again with the same account');
reset role;
select results_eq($$ select c.id, c.calendar_id, c.failing_since, c.told_at, c.last_error, t.secret
                     from google.calendar_connections c join google.calendar_tokens t on t.connection_id = c.id
                     where c.member_id = 'aaaaaaaa-0000-4000-8000-000000000132' $$,
  $$ select id, 'made-up-adult-a', null::timestamptz, null::timestamptz, null::text, pg_temp.sealed('c2') from first_connection $$,
  'the same account keeps its calendar, gets the new token, and earlier failures no longer count');

set local role authenticated;
select isnt(google.calendar_connection_for('another@example.com'), (select id from first_connection),
  'another account is another connection');
select lives_ok($$ select pg_temp.connect('another@example.com', 'c3') $$, 'connecting again with another account');
reset role;
select results_eq($$ select c.google_email, c.ended_reason, c.removal, c.removal_until, t.secret
                     from google.calendar_connections c join google.calendar_tokens t on t.connection_id = c.id
                     where c.member_id = 'aaaaaaaa-0000-4000-8000-000000000132' order by c.ended_at nulls last $$,
  $$ values ('adult.a@example.com', 'replaced', 'pending', now() + interval '24 hours', pg_temp.sealed('c2')),
            ('another@example.com', null, null, null, pg_temp.sealed('c3')) $$,
  'another account ends the first connection as replaced, with its calendar to be removed');

-- ---- Disconnecting: what happens to the token (research R9) ---------------------------------------------------

set local role authenticated;
select lives_ok($$ select google.disconnect_calendar() $$, 'an adult disconnects');
select lives_ok($$ select google.disconnect_calendar() $$, 'disconnecting twice does nothing more');
reset role;
select results_eq($$ select c.ended_reason, c.removal, t.secret, t.cleared_at
                     from google.calendar_connections c join google.calendar_tokens t on t.connection_id = c.id
                     where c.google_email = 'another@example.com' $$,
  $$ values ('disconnected', null::text, null::bytea, now()) $$,
  'without a calendar there is nothing to remove, and the token is emptied at once');

-- A sync that's going may be making the calendar right now.
set local role authenticated;
select pg_temp.connect('third@example.com', 'c4');
reset role;
update google.calendar_connections set claimed_until = now() + interval '5 minutes' where google_email = 'third@example.com';
set local role authenticated;
select google.disconnect_calendar();
reset role;
select results_eq($$ select c.removal, t.secret
                     from google.calendar_connections c join google.calendar_tokens t on t.connection_id = c.id
                     where c.google_email = 'third@example.com' $$,
  $$ values ('pending', pg_temp.sealed('c4')) $$,
  'a calendar that may be being made is removed too');

-- ---- Leaving, being removed, deleting the house (AC-6.2) ---------------------------------------------------------

set local role authenticated;
select pg_temp.connect('fourth@example.com', 'c5');
select throws_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000131') $$,
  '42501', null, '013 AC-6.2 leaving, being removed or the house being deleted ends the calendar connection, for the right callers only: not another adult');
select throws_ok($$ select google.release_house() $$,
  '42501', null, '013 AC-6.2 an adult who isn''t an admin can''t release the house');
reset role;

select pg_temp.sign_in('d0000000-0000-4000-8000-000000000131');
set local role authenticated;
select throws_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000132') $$,
  '42501', null, '013 AC-6.2 an admin of another house can''t release a member');
reset role;

select pg_temp.sign_in('a0000000-0000-4000-8000-000000000131');
set local role authenticated;
select lives_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000132') $$,
  '013 AC-6.2 an admin of the house releases a member');
select lives_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000131') $$,
  '013 AC-6.2 a member releases themself');
reset role;
select results_eq($$ select c.google_email, c.ended_reason, c.removal, t.secret is null
                     from google.calendar_connections c join google.calendar_tokens t on t.connection_id = c.id
                     where c.google_email in ('fourth@example.com', 'admin.a.calendar@example.com') order by 1 $$,
  $$ values ('admin.a.calendar@example.com', 'left', 'pending', false), ('fourth@example.com', 'removed', null, true) $$,
  '013 AC-6.2 it ends as left or removed, and the token stays only while there is a calendar to remove');

-- Both adults connect again, and the admin deletes the house.
select pg_temp.sign_in('b0000000-0000-4000-8000-000000000131');
set local role authenticated;
select pg_temp.connect('fifth@example.com', 'c6');
reset role;
select pg_temp.sign_in('a0000000-0000-4000-8000-000000000131');
set local role authenticated;
select pg_temp.connect('sixth@example.com', 'c7');
select lives_ok($$ select google.release_house() $$, '013 AC-6.2 an admin releases their own house');
reset role;
select results_eq($$ select google_email, ended_reason from google.calendar_connections
                     where google_email in ('fifth@example.com', 'sixth@example.com') order by 1 $$,
  $$ values ('fifth@example.com', 'house_deleted'), ('sixth@example.com', 'house_deleted') $$,
  '013 AC-6.2 deleting the house ends every calendar connection of it');
select is((select ended_at from google.calendar_connections where id = '1b000000-0000-4000-8000-000000000131'), null,
  'another house''s connection is untouched');

-- ---- A kid, a login without a house, and nobody ---------------------------------------------------------------------

select throws_ok($$ update identity.members set user_id = 'b0000000-0000-4000-8000-000000000131' where id = 'aaaaaaaa-0000-4000-8000-000000000133' $$,
  '23514', null, 'a kid has no login to connect with');
-- Even acting as the kid, as the founding functions can.
select pg_temp.sign_in('e0000000-0000-4000-8000-000000000131');
select set_config('homi.acting_member_id', 'aaaaaaaa-0000-4000-8000-000000000133', true);
set local role authenticated;
select throws_ok($$ select pg_temp.connect('kid@example.com', 'c8') $$, '42501', null, 'a kid can''t connect');
reset role;
select set_config('homi.acting_member_id', '', true);
set local role authenticated;
select throws_ok($$ select pg_temp.connect('nobody@example.com', 'c8') $$, '42501', null, 'a login without a house can''t connect');
select throws_ok($$ select google.disconnect_calendar() $$, '42501', null, 'nor disconnect');
select throws_ok($$ select google.release_house() $$, '42501', null, 'nor release a house');
reset role;
set local role anon;
select throws_ok($$ select google.connect_calendar(gen_random_uuid(), 'x@example.com', '\x00') $$,
  '42501', null, 'a signed-out visitor can''t connect');
reset role;

-- ---- The audit log (AC-6.7) --------------------------------------------------------------------------------------------

select is_empty($$ select id from platform.audit_log
                   where table_name = 'google.calendar_tokens'
                     and (coalesce(before ->> 'secret', '[secret]') <> '[secret]'
                          or coalesce(after ->> 'secret', '[secret]') <> '[secret]') $$,
  '013 AC-6.7 the signed-in role can''t read the calendar''s token table, and the audit log holds [secret]');
select ok(exists (select 1 from platform.audit_log
                  where table_name = 'google.calendar_tokens' and action = 'update'
                    and before ->> 'secret' = '[secret]' and after ? 'secret' and after ->> 'secret' is null),
  '013 AC-6.7 emptying a token is still in the audit log, under its own table''s name');

-- ---- Erasing a person (AC-6.2; migration 0048) --------------------------------------------------------------------------

-- Admin B's calendar was made, so removing it needs Google; an earlier connection of theirs is over.
insert into google.calendar_connections (id, house_id, member_id, google_email, syncs_from, ended_at, ended_reason) values
  ('1b000000-0000-4000-8000-000000000139', '22222222-0000-4000-8000-000000000132', 'bbbbbbbb-0000-4000-8000-000000000131',
   'earlier@example.com', '2026-01-01', now(), 'disconnected');
create temporary table others on commit drop as
  select count(*)::int as kept from google.calendar_connections where house_id = '11111111-0000-4000-8000-000000000131';

select pg_temp.sign_in('d0000000-0000-4000-8000-000000000131');
set local role authenticated;
select throws_ok($$ select google.erase_member('bbbbbbbb-0000-4000-8000-000000000131') $$,
  '42501', null, '013 AC-6.2 nobody signed in can erase, not even themself');
select throws_ok($$ select google.erase_removed_calendar('1b000000-0000-4000-8000-000000000131') $$,
  '42501', null, '013 AC-6.2 nor what the removal kept');
reset role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select throws_ok($$ select google.erase_calendars(array['1a000000-0000-4000-8000-000000000131'::uuid]) $$,
  '42501', null, 'nobody calls the shared part directly');
select lives_ok($$ select google.erase_member('bbbbbbbb-0000-4000-8000-000000000131') $$,
  '013 AC-6.2 the erasure path erases a person''s calendar');
reset role;
select results_eq(
  $$ select id, removal, erase_when_removed from google.calendar_connections
     where member_id = 'bbbbbbbb-0000-4000-8000-000000000131' $$,
  $$ values ('1b000000-0000-4000-8000-000000000131'::uuid, 'pending', true) $$,
  '013 AC-6.2 only the connection whose calendar is still to be removed stays, marked');
select is_empty($$ select id::text from google.calendar_entries where member_id = 'bbbbbbbb-0000-4000-8000-000000000131'
                   union all select id::text from platform.audit_log where table_name = 'google.calendar_entries'
                     and house_id = '22222222-0000-4000-8000-000000000132' $$,
  '013 AC-6.2 what was sent is gone at once');

set local role service_role;
select google.erase_removed_calendar('1b000000-0000-4000-8000-000000000131');
select isnt_empty($$ select id from google.calendar_connections where id = '1b000000-0000-4000-8000-000000000131' $$,
  'it stays while the removal is waiting');
update google.calendar_connections set removal = 'gave_up', removal_until = null
where id = '1b000000-0000-4000-8000-000000000131';
select google.erase_removed_calendar('1b000000-0000-4000-8000-000000000131');
reset role;
select is_empty($$ select id::text from google.calendar_connections where house_id = '22222222-0000-4000-8000-000000000132'
                   union all select id::text from google.calendar_tokens where house_id = '22222222-0000-4000-8000-000000000132'
                   union all select id::text from platform.audit_log where house_id = '22222222-0000-4000-8000-000000000132'
                     and table_name like 'google.calendar%' $$,
  '013 AC-6.2 once it''s over, the connection, its access and their audit entries are gone for good');
select is((select count(*)::int from google.calendar_connections where house_id = '11111111-0000-4000-8000-000000000131'),
  (select kept from others), '013 AC-6.2 another person''s are untouched');

select * from finish();
rollback;
