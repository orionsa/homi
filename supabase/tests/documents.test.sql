-- Spec 010, T001: the documents schema's rules (specs/010-documents-renewals/
-- data-model.md; research R1, R2, R6, R11). Rows are this test's own, so it
-- passes with or without the seed data. The bucket's upload and read rules
-- are tested with T013.
begin;
select plan(32);

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000101', 'docs-admin-a@example.com'),
  ('b0000000-0000-4000-8000-000000000101', 'docs-adult-a@example.com'),
  ('d0000000-0000-4000-8000-000000000101', 'docs-admin-b@example.com');

insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000101', 'Documents House A'),
  ('22222222-0000-4000-8000-000000000102', 'Documents House B');
insert into identity.members (id, house_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000103', '11111111-0000-4000-8000-000000000101', 'Kid A', 3, 'kid');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000101', '11111111-0000-4000-8000-000000000101',
   'a0000000-0000-4000-8000-000000000101', 'Admin A', 1, 'admin'),
  ('aaaaaaaa-0000-4000-8000-000000000102', '11111111-0000-4000-8000-000000000101',
   'b0000000-0000-4000-8000-000000000101', 'Adult A', 2, 'adult'),
  ('bbbbbbbb-0000-4000-8000-000000000101', '22222222-0000-4000-8000-000000000102',
   'd0000000-0000-4000-8000-000000000101', 'Admin B', 4, 'admin');

insert into documents.documents (id, house_id, name, type, expires_on) values
  ('d1000000-0000-4000-8000-000000000101', '11111111-0000-4000-8000-000000000101', 'Car insurance', 'insurance', '2027-03-31'),
  ('d2000000-0000-4000-8000-000000000101', '22222222-0000-4000-8000-000000000102', 'Fridge warranty', 'warranty', '2027-06-30');

-- Adds a document to House A with one column set, for the checks below.
create function pg_temp.add_document(extra text) returns void language plpgsql as $$
begin
  execute format(
    'insert into documents.documents (house_id, name, type, expires_on %s',
    extra);
end;
$$;

-- ---- Documents: field rules (data-model.md, documents.documents) ---------------------

select throws_ok($$ insert into documents.documents (house_id, name, type, expires_on, member_id, car_label)
                    values ('11111111-0000-4000-8000-000000000101', 'Car test', 'car_test', '2027-01-31',
                            'aaaaaaaa-0000-4000-8000-000000000101', 'Mazda') $$,
  '23514', null, '010 AC-1.3 a document can''t have both a member and a car');
select lives_ok($$ insert into documents.documents (house_id, name, type, expires_on, member_id)
                   values ('11111111-0000-4000-8000-000000000101', 'Kid passport', 'passport', '2030-01-31',
                           'aaaaaaaa-0000-4000-8000-000000000103') $$,
  'a kid can own a document');
select lives_ok($$ insert into documents.documents (house_id, name, type, expires_on, car_label)
                   values ('11111111-0000-4000-8000-000000000101', 'Car test', 'car_test', '2027-01-31', 'Mazda') $$,
  'a car can own a document');

-- No file on ID documents (AC-2.2): a path of the right shape, so only that check refuses it.
create function pg_temp.id_document_with_file(doc_type text) returns void language plpgsql as $$
declare
  doc uuid := gen_random_uuid();
begin
  insert into documents.documents (id, house_id, name, type, expires_on, file_path, file_name, file_size)
  values (doc, '11111111-0000-4000-8000-000000000101', 'ID', doc_type, '2030-01-31',
          '11111111-0000-4000-8000-000000000101/documents/' || doc || '/' || gen_random_uuid() || '.pdf',
          'id.pdf', 1000);
end;
$$;
select throws_ok($$ select pg_temp.id_document_with_file('passport') $$,
  '23514', null, '010 AC-2.2 the table refuses a file on a passport, an ID card or a driving licence: passport');
select throws_ok($$ select pg_temp.id_document_with_file('id_card') $$,
  '23514', null, '010 AC-2.2 the table refuses a file on a passport, an ID card or a driving licence: ID card');
select throws_ok($$ select pg_temp.id_document_with_file('licence') $$,
  '23514', null, '010 AC-2.2 the table refuses a file on a passport, an ID card or a driving licence: licence');
select lives_ok($$ select pg_temp.id_document_with_file('other') $$,
  'another type holds a file under its own house and document');
select throws_ok($$ update documents.documents set type = 'passport'
                    where house_id = '11111111-0000-4000-8000-000000000101' and file_path is not null $$,
  '23514', null, '010 AC-2.2 the table refuses a file on a passport, an ID card or a driving licence: by a type change');

select throws_ok($$ update documents.documents
                    set file_path = '11111111-0000-4000-8000-000000000101/documents/d1000000-0000-4000-8000-000000000101/f.pdf'
                    where id = 'd1000000-0000-4000-8000-000000000101' $$,
  '23514', null, 'a file path without its name and size is refused');
select throws_ok($$ update documents.documents
                    set file_path = '11111111-0000-4000-8000-000000000101/documents/d2000000-0000-4000-8000-000000000101/f.pdf',
                        file_name = 'f.pdf', file_size = 100
                    where id = 'd1000000-0000-4000-8000-000000000101' $$,
  '23514', null, 'a file path under another document is refused');
select throws_ok($$ update documents.documents
                    set file_path = '22222222-0000-4000-8000-000000000102/documents/d1000000-0000-4000-8000-000000000101/f.pdf',
                        file_name = 'f.pdf', file_size = 100
                    where id = 'd1000000-0000-4000-8000-000000000101' $$,
  '23514', null, 'a file path under another house is refused');
select throws_ok($$ update documents.documents
                    set file_path = '11111111-0000-4000-8000-000000000101/documents/d1000000-0000-4000-8000-000000000101/f.pdf',
                        file_name = 'f.pdf', file_size = 3145729
                    where id = 'd1000000-0000-4000-8000-000000000101' $$,
  '23514', null, 'a file over 3 MB is refused');

select throws_ok($$ select pg_temp.add_document(', lead_days) values (''11111111-0000-4000-8000-000000000101'', ''A'', ''other'', ''2027-01-01'', 0)') $$,
  '23514', null, 'a lead time of 0 days is refused');
select throws_ok($$ select pg_temp.add_document(', lead_days) values (''11111111-0000-4000-8000-000000000101'', ''A'', ''other'', ''2027-01-01'', 181)') $$,
  '23514', null, 'a lead time of 181 days is refused');
select is((select lead_days from documents.documents where id = 'd1000000-0000-4000-8000-000000000101'), 30::smallint,
  'the lead time is 30 days when not given');
select throws_ok($$ select pg_temp.add_document(') values (''11111111-0000-4000-8000-000000000101'', '''', ''other'', ''2027-01-01'')') $$,
  '23514', null, 'an empty name is refused');
select throws_ok($$ select pg_temp.add_document(') values (''11111111-0000-4000-8000-000000000101'', '' Padded '', ''other'', ''2027-01-01'')') $$,
  '23514', null, 'an untrimmed name is refused');
select throws_ok($$ select pg_temp.add_document(') values (''11111111-0000-4000-8000-000000000101'', ''A'', ''lease'', ''2027-01-01'')') $$,
  '23514', null, 'an unknown type is refused');

select throws_ok($$ insert into documents.documents (house_id, name, type, expires_on, member_id)
                    values ('11111111-0000-4000-8000-000000000101', 'Passport', 'passport', '2030-01-31',
                            'bbbbbbbb-0000-4000-8000-000000000101') $$,
  '23503', null, 'a document can''t belong to a member of another house');

-- ---- Snoozes: field rules (data-model.md, documents.renewal_snoozes) -------------------

insert into documents.renewal_snoozes (id, house_id, member_id, document_id, task_id, remind_at) values
  ('5a000000-0000-4000-8000-000000000101', '11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000101',
   'd1000000-0000-4000-8000-000000000101', 'ea000000-0000-4000-8000-000000000101', '2027-03-02 07:00+00');

select throws_ok($$ insert into documents.renewal_snoozes (house_id, member_id, document_id, task_id, remind_at)
                    values ('11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000101',
                            'd1000000-0000-4000-8000-000000000101', 'ea000000-0000-4000-8000-000000000101', '2027-03-08 07:00+00') $$,
  '23505', null, 'a person has one waiting snooze per renewal task');
update documents.renewal_snoozes set sent_at = now() where id = '5a000000-0000-4000-8000-000000000101';
select lives_ok($$ insert into documents.renewal_snoozes (id, house_id, member_id, document_id, task_id, remind_at)
                   values ('5b000000-0000-4000-8000-000000000101', '11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000101',
                           'd1000000-0000-4000-8000-000000000101', 'ea000000-0000-4000-8000-000000000101', '2027-03-08 07:00+00') $$,
  'a sent snooze frees its place');
update documents.renewal_snoozes set deleted_at = now() where id = '5b000000-0000-4000-8000-000000000101';
select lives_ok($$ insert into documents.renewal_snoozes (house_id, member_id, document_id, task_id, remind_at)
                   values ('11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000101',
                           'd1000000-0000-4000-8000-000000000101', 'ea000000-0000-4000-8000-000000000101', '2027-03-09 07:00+00') $$,
  'a soft-deleted snooze frees its place');
select throws_ok($$ insert into documents.renewal_snoozes (house_id, member_id, document_id, task_id, remind_at)
                    values ('11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000102',
                            'd2000000-0000-4000-8000-000000000101', 'ea000000-0000-4000-8000-000000000101', '2027-03-09 07:00+00') $$,
  '23503', null, 'a snooze can''t be for another house''s document');
select throws_ok($$ insert into documents.renewal_snoozes (house_id, member_id, document_id, task_id, remind_at)
                    values ('11111111-0000-4000-8000-000000000101', 'bbbbbbbb-0000-4000-8000-000000000101',
                            'd1000000-0000-4000-8000-000000000101', 'ea000000-0000-4000-8000-000000000101', '2027-03-09 07:00+00') $$,
  '23503', null, 'a snooze can''t be for a member of another house');

-- ---- Only the person, for snoozes (R6) --------------------------------------------------

-- Adult A is in the same house as Admin A, who has the snoozes above.
select set_config('request.jwt.claims',
  '{"sub": "b0000000-0000-4000-8000-000000000101", "email": "docs-adult-a@example.com", "role": "authenticated"}', true);
set local role authenticated;

select is_empty($$ select id from documents.renewal_snoozes $$,
  'a member can''t read another member''s snoozes');
create temp table changed (n int) on commit drop;
grant all on changed to authenticated;
with s as (update documents.renewal_snoozes set sent_at = now() returning 1)
insert into changed select count(*) from s;
select is((select n from changed), 0, 'a member can''t change another member''s snoozes');
select throws_ok($$ insert into documents.renewal_snoozes (house_id, member_id, document_id, task_id, remind_at)
                    values ('11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000101',
                            'd1000000-0000-4000-8000-000000000101', 'eb000000-0000-4000-8000-000000000101', '2027-03-09 07:00+00') $$,
  '42501', null, 'a member can''t snooze for someone else');
select lives_ok($$ insert into documents.renewal_snoozes (house_id, member_id, document_id, task_id, remind_at)
                   values ('11111111-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000102',
                           'd1000000-0000-4000-8000-000000000101', 'eb000000-0000-4000-8000-000000000101', '2027-03-09 07:00+00') $$,
  'a member snoozes for themself');
reset role;

-- ---- History and no hard delete (AC-6.1) ----------------------------------------------

select set_config('request.jwt.claims',
  '{"sub": "a0000000-0000-4000-8000-000000000101", "email": "docs-admin-a@example.com", "role": "authenticated"}', true);
set local role authenticated;
update documents.documents set expires_on = '2028-03-31' where id = 'd1000000-0000-4000-8000-000000000101';
reset role;

select results_eq(
  $$ select a.action, a.actor_member_id, a.before ->> 'expires_on', a.after ->> 'expires_on'
     from platform.audit_log a
     where a.table_name = 'documents.documents' and a.row_id = 'd1000000-0000-4000-8000-000000000101'
       and a.action = 'update' $$,
  $$ values ('update'::text, 'aaaaaaaa-0000-4000-8000-000000000101'::uuid, '2027-03-31'::text, '2028-03-31'::text) $$,
  '010 AC-6.1 a document change is in the house''s audit log with who made it, and a document can''t be hard-deleted: the log');

set local role authenticated;
select throws_ok($$ delete from documents.documents where id = 'd1000000-0000-4000-8000-000000000101' $$,
  '42501', null, '010 AC-6.1 a document change is in the house''s audit log with who made it, and a document can''t be hard-deleted: no delete');
reset role;

-- ---- The release switch and the bucket (R7, R11) ------------------------------------------

select is((select enabled_in_production from platform.release_switches where feature = 'documents'), false,
  'the documents switch exists and starts off');
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'documents' $$,
  $$ values (false, 3145728::bigint, array['application/pdf', 'image/webp', 'image/jpeg']) $$,
  'the documents bucket is private, 3 MB, PDF, WebP and JPEG');

select * from finish();
rollback;
