-- Spec 010, T022 (AC-8.5; research R10): erasing a person's account removes
-- the documents that were theirs (their passport, their driving licence) for
-- good, with the snoozes on them and the person's own snoozes, and their
-- audit entries, as notifications.erase_member does (migrations 0028–0029).
--
-- It answers every file path those documents ever had, for the erasure path
-- to delete from the `documents` bucket with the service role:
--   - each document's current file;
--   - every file named in the document's audit entries (replaced, removed, or
--     dropped when it became an ID document);
--   - every object stored under `<house>/documents/<document id>/`: a file
--     uploaded whose attaching then failed is in neither of the two above.
--
-- Renewal tasks stay, done ones included, under tasks' own erasure rules;
-- their `renewal_document_id` then points at nothing. Only the service role,
-- in the erasure path's system transaction, may call it.

create function documents.erase_member(member uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  theirs uuid[];
  gone uuid[];
  paths text[];
begin
  if not notifications.called_by_job() then
    raise exception 'Only the account-erasure path erases a person'
      using errcode = 'insufficient_privilege';
  end if;

  -- Their documents, deleted ones included.
  select coalesce(array_agg(d.id), '{}') into theirs
  from documents.documents d where d.member_id = member;

  -- Every file path those documents ever had.
  select coalesce(array_agg(distinct path order by path), '{}') into paths from (
    select d.file_path as path from documents.documents d
    where d.id = any(theirs) and d.file_path is not null
    union
    select a.before ->> 'file_path' from platform.audit_log a
    where a.table_name = 'documents.documents' and a.row_id = any(theirs)
      and a.before ->> 'file_path' is not null
    union
    select a.after ->> 'file_path' from platform.audit_log a
    where a.table_name = 'documents.documents' and a.row_id = any(theirs)
      and a.after ->> 'file_path' is not null
    union
    select o.name from storage.objects o
    join documents.documents d on d.id = any(theirs)
    where o.bucket_id = 'documents'
      and o.name like d.house_id::text || '/documents/' || d.id::text || '/%'
  ) files;

  perform set_config('platform.erasing', 'on', true);

  -- The snoozes that go: the person's own, and anyone's on their documents.
  select coalesce(array_agg(s.id), '{}') into gone from documents.renewal_snoozes s
  where s.member_id = member or s.document_id = any(theirs);

  delete from documents.renewal_snoozes s where s.id = any(gone);
  delete from documents.documents d where d.id = any(theirs);
  delete from platform.audit_log a
  where (a.table_name = 'documents.renewal_snoozes' and a.row_id = any(gone))
     or (a.table_name = 'documents.documents' and a.row_id = any(theirs));

  perform set_config('platform.erasing', '', true);
  return paths;
end;
$$;

revoke all on function documents.erase_member(uuid) from public;
grant execute on function documents.erase_member(uuid) to service_role;
