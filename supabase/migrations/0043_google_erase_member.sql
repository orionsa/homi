-- Spec 011, T016 (AC-6.4; research R11): erasing a person's account removes
-- what Homi keeps about their Google Drive for good: their tokens,
-- connections, the records of their spreadsheets and their runs, with their
-- audit entries, as documents.erase_member does (migration 0039). Their
-- `sheets_export_failed` notifications go with notifications.erase_member.
--
-- The spreadsheets in their own Google Drive aren't Homi's, and stay. Only
-- the service role, in the erasure path's system transaction, may call it.

create function google.erase_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  runs uuid[];
  sheets uuid[];
  tokens uuid[];
  connections uuid[];
begin
  if not notifications.called_by_job() then
    raise exception 'Only the account-erasure path erases a person'
      using errcode = 'insufficient_privilege';
  end if;

  perform set_config('platform.erasing', 'on', true);

  -- Deleted ones included; each before what it points at.
  with gone as (delete from google.export_runs r
                where r.member_id = erase_member.member returning r.id)
  select coalesce(array_agg(id), '{}') into runs from gone;

  with gone as (delete from google.spreadsheets s
                where s.member_id = erase_member.member returning s.id)
  select coalesce(array_agg(id), '{}') into sheets from gone;

  with gone as (delete from google.drive_tokens t
                using google.drive_connections c
                where c.id = t.connection_id and c.member_id = erase_member.member returning t.id)
  select coalesce(array_agg(id), '{}') into tokens from gone;

  with gone as (delete from google.drive_connections c
                where c.member_id = erase_member.member returning c.id)
  select coalesce(array_agg(id), '{}') into connections from gone;

  delete from platform.audit_log a
  where (a.table_name = 'google.export_runs' and a.row_id = any(runs))
     or (a.table_name = 'google.spreadsheets' and a.row_id = any(sheets))
     or (a.table_name = 'google.drive_tokens' and a.row_id = any(tokens))
     or (a.table_name = 'google.drive_connections' and a.row_id = any(connections));

  perform set_config('platform.erasing', '', true);
end;
$$;

revoke all on function google.erase_member(uuid) from public;
grant execute on function google.erase_member(uuid) to service_role;
