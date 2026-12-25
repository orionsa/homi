-- Spec 011, T001: the google schema's rules (specs/011-sheets-export/data-model.md;
-- research R1, R4, R8, R11). Rows are this test's own, so it passes with or
-- without the seed data.
begin;
select plan(75);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000111', 'google-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000111', 'google-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000111', 'google-admin-b@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000111', 'Google House A'),
  ('22222222-0000-4000-8000-000000000112', 'Google House B');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000111', '11111111-0000-4000-8000-000000000111',
   'a0000000-0000-4000-8000-000000000111', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000112', '11111111-0000-4000-8000-000000000111',
   'b0000000-0000-4000-8000-000000000111', 'Adult A', 2, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000111', '22222222-0000-4000-8000-000000000112',
   'd0000000-0000-4000-8000-000000000111', 'Admin B', 4, 'admin');

-- Made-up encrypted tokens, 64 bytes each: only their size is checked here.
create function pg_temp.sealed(fill text) returns bytea language sql immutable as $$
  select decode(repeat(fill, 64), 'hex');
$$;

-- One connection, token, spreadsheet and finished run for Admin A and for Admin B.
insert into google.drive_connections (id, house_id, member_id, google_email) values
  ('1a000000-0000-4000-8000-000000000111', '11111111-0000-4000-8000-000000000111', 'aaaaaaaa-0000-4000-8000-000000000111', 'admin.a.drive@example.com'),
  ('1b000000-0000-4000-8000-000000000111', '22222222-0000-4000-8000-000000000112', 'bbbbbbbb-0000-4000-8000-000000000111', 'admin.b.drive@example.com');
insert into google.drive_tokens (id, house_id, connection_id, secret) values
  ('2a000000-0000-4000-8000-000000000111', '11111111-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', pg_temp.sealed('a1')),
  ('2b000000-0000-4000-8000-000000000111', '22222222-0000-4000-8000-000000000112', '1b000000-0000-4000-8000-000000000111', pg_temp.sealed('b1'));
insert into google.spreadsheets (id, house_id, member_id, connection_id, google_file_id, language) values
  ('3a000000-0000-4000-8000-000000000111', '11111111-0000-4000-8000-000000000111', 'aaaaaaaa-0000-4000-8000-000000000111',
   '1a000000-0000-4000-8000-000000000111', 'file-of-admin-a-000001', 'he'),
  ('3b000000-0000-4000-8000-000000000111', '22222222-0000-4000-8000-000000000112', 'bbbbbbbb-0000-4000-8000-000000000111',
   '1b000000-0000-4000-8000-000000000111', 'file-of-admin-b-000001', 'en');
insert into google.export_runs (id, house_id, member_id, spreadsheet_id, kind, result, finished_at) values
  ('4a000000-0000-4000-8000-000000000111', '11111111-0000-4000-8000-000000000111', 'aaaaaaaa-0000-4000-8000-000000000111',
   '3a000000-0000-4000-8000-000000000111', 'export', 'ok', now()),
  ('4b000000-0000-4000-8000-000000000111', '22222222-0000-4000-8000-000000000112', 'bbbbbbbb-0000-4000-8000-000000000111',
   '3b000000-0000-4000-8000-000000000111', 'export', 'ok', now());

-- ---- Connections --------------------------------------------------------------------------

create function pg_temp.connect(member uuid, email text default 'someone@example.com',
                                house uuid default '11111111-0000-4000-8000-000000000111')
returns void language sql as $$
  insert into google.drive_connections (house_id, member_id, google_email) values (house, member, email);
$$;

select throws_ok($$ select pg_temp.connect('aaaaaaaa-0000-4000-8000-000000000111') $$,
  '23505', null, 'an adult has one active connection');
select throws_ok($$ select pg_temp.connect('aaaaaaaa-0000-4000-8000-000000000112', 'not an address') $$,
  '23514', null, 'the Google account is an email address');
select throws_ok($$ update google.drive_connections set ended_at = now() where id = '1a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'an ended connection says why');
select throws_ok($$ update google.drive_connections set ended_reason = 'left' where id = '1a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'an active connection has no reason to have ended');
select throws_ok($$ update google.drive_connections set ended_at = now(), ended_reason = 'bored' where id = '1a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a connection ends for one of the four known reasons');
-- Ended ones, so the one-active rule doesn't answer first.
select throws_ok($$ insert into google.drive_connections (house_id, member_id, google_email, ended_at, ended_reason)
                    values ('11111111-0000-4000-8000-000000000111', 'bbbbbbbb-0000-4000-8000-000000000111',
                            'someone@example.com', now(), 'left') $$,
  '23503', null, 'a connection belongs to a member of its house');

-- ---- Tokens ---------------------------------------------------------------------------------

select throws_ok($$ insert into google.drive_tokens (house_id, connection_id, secret)
                    values ('11111111-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', pg_temp.sealed('a2')) $$,
  '23505', null, 'a connection has one token row');
-- An earlier connection in House B, without a token.
insert into google.drive_connections (id, house_id, member_id, google_email, ended_at, ended_reason) values
  ('1b000000-0000-4000-8000-000000000112', '22222222-0000-4000-8000-000000000112', 'bbbbbbbb-0000-4000-8000-000000000111',
   'admin.b.old@example.com', now(), 'disconnected');
select throws_ok($$ insert into google.drive_tokens (house_id, connection_id, secret)
                    values ('11111111-0000-4000-8000-000000000111', '1b000000-0000-4000-8000-000000000112', pg_temp.sealed('a2')) $$,
  '23503', null, 'a token''s connection is in its house');
select throws_ok($$ update google.drive_tokens set secret = '\x01' where id = '2a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a secret too short to be an encrypted one is refused');
select throws_ok($$ update google.drive_tokens set secret = null where id = '2a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'an emptied token says when');
select throws_ok($$ update google.drive_tokens set cleared_at = now() where id = '2a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a token that is still there wasn''t emptied');

-- ---- Spreadsheets ---------------------------------------------------------------------------

create function pg_temp.add_sheet(member uuid, connection uuid, file text default 'another-file-0000000001',
                                  lang text default 'he', keep boolean default false)
returns void language sql as $$
  insert into google.spreadsheets (house_id, member_id, connection_id, google_file_id, language, keep_up_to_date)
  values ('11111111-0000-4000-8000-000000000111', member, connection, file, lang, keep);
$$;

select throws_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', 'https://evil.example/x?file') $$,
  '23514', null, 'a file id holds only letters, digits, - and _');
select throws_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', 'short') $$,
  '23514', null, 'a file id has 20 characters at least');
select throws_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', lang => 'fr') $$,
  '23514', null, 'a spreadsheet is in Hebrew or English');
select throws_ok($$ select pg_temp.add_sheet('bbbbbbbb-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111') $$,
  '23503', null, 'a spreadsheet belongs to a member of its house');
select throws_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000111', '1b000000-0000-4000-8000-000000000111') $$,
  '23503', null, 'a spreadsheet''s connection is in its house');
select throws_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000112', '1a000000-0000-4000-8000-000000000111') $$,
  '23503', null, 'a spreadsheet''s connection is its own adult''s, not another''s in the house');
select throws_ok($$ update google.spreadsheets set last_result = 'failed' where id = '3a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a spreadsheet''s last result is one of the known ones');
select throws_ok($$ update google.spreadsheets set failed_nights = 4 where id = '3a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'failed nights are counted up to 3');
select throws_ok($$ update google.spreadsheets set keep_up_to_date = true, stopped_at = now() where id = '3a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a stopped spreadsheet isn''t kept up to date');

-- One kept up to date per adult; turning it off frees the place (AC-3.6).
update google.spreadsheets set keep_up_to_date = true where id = '3a000000-0000-4000-8000-000000000111';
select throws_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', 'second-file-00000000001', keep => true) $$,
  '23505', null, '011 AC-3.6 each adult can keep one spreadsheet up to date: not two');
select lives_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000111', '1a000000-0000-4000-8000-000000000111', 'second-file-00000000001') $$,
  'an adult can have many spreadsheets');
select pg_temp.connect('aaaaaaaa-0000-4000-8000-000000000112', 'adult.a.drive@example.com');
select lives_ok($$ select pg_temp.add_sheet('aaaaaaaa-0000-4000-8000-000000000112',
                     (select id from google.drive_connections where member_id = 'aaaaaaaa-0000-4000-8000-000000000112'),
                     'file-of-adult-a-000001', keep => true) $$,
  '011 AC-3.6 each adult can keep one spreadsheet up to date, and two adults of a house one each');
update google.spreadsheets set keep_up_to_date = false where id = '3a000000-0000-4000-8000-000000000111';
select lives_ok($$ update google.spreadsheets set keep_up_to_date = true where google_file_id = 'second-file-00000000001' $$,
  'a spreadsheet turned off frees its place');

-- ---- Runs --------------------------------------------------------------------------------------

create function pg_temp.start_run(member uuid, kind text default 'export', sheet uuid default null)
returns void language sql as $$
  insert into google.export_runs (house_id, member_id, kind, spreadsheet_id)
  values ('11111111-0000-4000-8000-000000000111', member, kind, sheet);
$$;

select lives_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000111') $$,
  'an export starts without a spreadsheet');
select throws_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000111', 'refresh') $$,
  '23505', null, 'an adult has one run at a time, a refresh included');
select lives_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000112') $$,
  'another adult runs their own at the same time');
select throws_ok($$ update google.export_runs set result = 'ok' where member_id = 'aaaaaaaa-0000-4000-8000-000000000111' and result = 'running' $$,
  '23514', null, 'a finished run says when');
update google.export_runs set result = 'failed', finished_at = now(), error_code = 'google_timeout'
  where member_id = 'aaaaaaaa-0000-4000-8000-000000000111' and result = 'running';
select lives_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000111', 'refresh', '3a000000-0000-4000-8000-000000000111') $$,
  'a finished run frees its place');
update google.export_runs set result = 'ok', finished_at = now() where result = 'running';
select throws_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000111', 'import') $$,
  '23514', null, 'a run is an export or a refresh');
select throws_ok($$ select pg_temp.start_run('bbbbbbbb-0000-4000-8000-000000000111') $$,
  '23503', null, 'a run belongs to a member of its house');
select throws_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000111', 'refresh', '3b000000-0000-4000-8000-000000000111') $$,
  '23503', null, 'a run''s spreadsheet is in its house');
select throws_ok($$ update google.export_runs set result = 'lost' where id = '4a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a run''s result is one of the known ones');
select throws_ok($$ update google.export_runs set error_code = 'The caller does not have permission' where id = '4a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a run keeps a short code, never Google''s own text');
select throws_ok($$ update google.export_runs set months = -1 where id = '4a000000-0000-4000-8000-000000000111' $$,
  '23514', null, 'a run wrote no fewer than zero months');

-- ---- Nothing is deleted for good -------------------------------------------------------------

select throws_ok($$ delete from google.drive_connections where id = '1a000000-0000-4000-8000-000000000111' $$,
  '42501', null, 'a connection is never deleted for good');
select throws_ok($$ delete from google.drive_tokens where id = '2a000000-0000-4000-8000-000000000111' $$,
  '42501', null, 'a token row is never deleted for good');

select is((select enabled_in_production from platform.release_switches where feature = 'export'), false,
  'the export switch exists and is off in production');

-- ---- Only the person (flagged point 4), inside one house -------------------------------------------

-- Adult A is in the same house as Admin A.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000111", "email": "google-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is_empty($$
  select 'connection' from google.drive_connections where member_id <> 'aaaaaaaa-0000-4000-8000-000000000112'
  union all select 'spreadsheet' from google.spreadsheets where member_id <> 'aaaaaaaa-0000-4000-8000-000000000112'
  union all select 'run' from google.export_runs where member_id <> 'aaaaaaaa-0000-4000-8000-000000000112' $$,
  'an adult can''t read another adult''s connection, spreadsheets or runs, in the same house or another');
select is((select count(*)::int from google.drive_connections), 1, 'an adult reads their own connection');

create temp table changed (t text, n int) on commit drop;
grant all on changed to authenticated;
with
  c as (update google.drive_connections set google_email = 'mine@example.com' where member_id = 'aaaaaaaa-0000-4000-8000-000000000111' returning 1),
  s as (update google.spreadsheets set deleted_at = now() where member_id = 'aaaaaaaa-0000-4000-8000-000000000111' returning 1),
  r as (update google.export_runs set deleted_at = now() where member_id = 'aaaaaaaa-0000-4000-8000-000000000111' returning 1)
insert into changed
  select 'connections', count(*) from c union all select 'spreadsheets', count(*) from s
  union all select 'runs', count(*) from r;
select is((select sum(n)::int from changed), 0,
  'an adult can''t change another adult''s connection, spreadsheets or runs');
select throws_ok($$ select pg_temp.start_run('aaaaaaaa-0000-4000-8000-000000000111') $$,
  '42501', null, 'an adult can''t start a run for another adult');
select throws_ok($$ select pg_temp.connect('aaaaaaaa-0000-4000-8000-000000000111') $$,
  '42501', null, 'an adult can''t connect an account for another adult');

-- The history of the others' rows is theirs too.
select is_empty($$ select 1 from platform.audit_log
                   where table_name like 'google.%'
                     and row_id in ('1a000000-0000-4000-8000-000000000111', '2a000000-0000-4000-8000-000000000111',
                                    '3a000000-0000-4000-8000-000000000111', '4a000000-0000-4000-8000-000000000111') $$,
  'an adult can''t read another adult''s Google address or files in the audit log');
select ok(exists (select 1 from platform.audit_log where table_name = 'google.drive_connections'),
  'an adult reads the history of their own connection');

-- ---- The token (AC-6.6) -----------------------------------------------------------------------------

select throws_ok($$ select secret from google.drive_tokens $$, '42501', null,
  '011 AC-6.6 the signed-in role can''t read the token table');
select throws_ok($$ insert into google.drive_tokens (house_id, connection_id, secret)
                    select house_id, id, '\x00' from google.drive_connections $$, '42501', null,
  '011 AC-6.6 the signed-in role can''t write the token table directly');
select is(google.my_drive_token(), null, 'without a saved token there is nothing to read');
select lives_ok($$ select google.save_drive_token(
                     (select id from google.drive_connections), pg_temp.sealed('c1')) $$,
  'an adult saves the token of their own connection');
select is(google.my_drive_token(), pg_temp.sealed('c1'),
  '011 AC-6.6 my_drive_token answers only the caller''s own');
select throws_ok($$ select google.save_drive_token('1a000000-0000-4000-8000-000000000111', pg_temp.sealed('c2')) $$,
  '42501', null, '011 AC-6.6 an adult can''t replace another adult''s token');
select throws_ok($$ select google.save_drive_token('1a000000-0000-4000-8000-000000000111', null) $$,
  '42501', null, 'an adult can''t empty another adult''s token');
select throws_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000111') $$,
  '42501', null, '011 AC-6.3 an adult who isn''t an admin can''t release someone else');

-- Emptied, then the connection ended: nothing can be saved on it again.
select google.save_drive_token((select id from google.drive_connections), null);
select is(google.my_drive_token(), null, 'an emptied token is gone');
update google.drive_connections set ended_at = now(), ended_reason = 'disconnected';
select throws_ok($$ select google.save_drive_token((select id from google.drive_connections), pg_temp.sealed('c3')) $$,
  '23514', null, 'an ended connection keeps no token');
select lives_ok($$ select pg_temp.connect('aaaaaaaa-0000-4000-8000-000000000112', 'adult.a.second@example.com') $$,
  'an ended connection frees its place: the adult connects again');
select google.save_drive_token((select id from google.drive_connections where ended_at is null), pg_temp.sealed('c4'));
reset role;

select is_empty($$ select id from platform.audit_log
                   where table_name = 'google.drive_tokens'
                     and (coalesce(before ->> 'secret', '[secret]') <> '[secret]'
                          or coalesce(after ->> 'secret', '[secret]') <> '[secret]') $$,
  '011 AC-6.6 the audit log holds [secret], never a value');
select ok(exists (select 1 from platform.audit_log
                  where table_name = 'google.drive_tokens' and action = 'update'
                    and before ->> 'secret' = '[secret]' and after ? 'secret' and after ->> 'secret' is null),
  '011 AC-6.6 emptying a token is still in the audit log');

-- ---- Leaving and removal (AC-6.3) ----------------------------------------------------------------------

-- Admin A removes Adult A, who has a token and a kept spreadsheet.
select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000111", "email": "google-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select google.release_member('bbbbbbbb-0000-4000-8000-000000000111') $$,
  '42501', null, '011 AC-6.3 an admin can''t release a member of another house');
select lives_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000112') $$,
  '011 AC-6.3 an admin of the house releases a member');
select lives_ok($$ select google.release_member('aaaaaaaa-0000-4000-8000-000000000111') $$,
  '011 AC-6.3 a member releases themself');
select is(google.my_drive_token(), null, 'after releasing themself nothing is left to read');
reset role;

select results_eq($$ select ended_reason from google.drive_connections
                     where house_id = '11111111-0000-4000-8000-000000000111' order by member_id, connected_at, ended_reason $$,
  $$ values ('left'), ('disconnected'), ('removed') $$,
  '011 AC-6.3 release_member ends the connection, as left or removed, and leaves earlier ends as they were');
select is_empty($$ select 1 from google.drive_tokens
                   where house_id = '11111111-0000-4000-8000-000000000111' and (secret is not null or cleared_at is null) $$,
  '011 AC-6.3 release_member empties the token');
select is_empty($$ select 1 from google.spreadsheets
                   where house_id = '11111111-0000-4000-8000-000000000111' and keep_up_to_date $$,
  '011 AC-6.3 release_member turns "Keep it up to date" off');
select is((select secret from google.drive_tokens where id = '2b000000-0000-4000-8000-000000000111'), pg_temp.sealed('b1'),
  'another house''s token is untouched');

-- A login without a house, and nobody at all.
select set_config('request.jwt.claims',
  '{"sub": "e0000000-0000-4000-8000-000000000111", "email": "google-nobody@example.com", "role": "authenticated"}', true);
set local role authenticated;
select is(google.my_drive_token(), null, 'a login without a house has no token');
select throws_ok($$ select google.release_member('bbbbbbbb-0000-4000-8000-000000000111') $$,
  '42501', null, 'a login without a house releases nobody');
reset role;
set local role anon;
select throws_ok($$ select google.my_drive_token() $$, '42501', null, 'a signed-out visitor can''t ask for a token');
reset role;

-- ---- Erasing a person (AC-6.4) ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000111", "email": "google-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select google.erase_member('aaaaaaaa-0000-4000-8000-000000000111') $$,
  '42501', null, '011 AC-6.4 nobody signed in can erase, not even themself');
reset role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;
select lives_ok($$ select google.erase_member('aaaaaaaa-0000-4000-8000-000000000112') $$,
  '011 AC-6.4 the erasure path erases a person');
reset role;
select is_empty($$ select id from google.drive_connections where member_id = 'aaaaaaaa-0000-4000-8000-000000000112'
                   union all select id from google.spreadsheets where member_id = 'aaaaaaaa-0000-4000-8000-000000000112'
                   union all select id from google.export_runs where member_id = 'aaaaaaaa-0000-4000-8000-000000000112' $$,
  '011 AC-6.4 their connections, spreadsheets and runs are gone');
select is_empty($$ select t.id from google.drive_tokens t
                   left join google.drive_connections c on c.id = t.connection_id where c.id is null $$,
  '011 AC-6.4 their tokens are gone');
select is_empty($$ select id from platform.audit_log
                   where table_name like 'google.%'
                     and coalesce(after, before) ->> 'member_id' = 'aaaaaaaa-0000-4000-8000-000000000112' $$,
  '011 AC-6.4 their audit entries are gone');
select is((select count(*)::int from google.drive_connections where member_id = 'aaaaaaaa-0000-4000-8000-000000000111'), 1,
  '011 AC-6.4 the other adult''s connection stays');

select * from finish();
rollback;
