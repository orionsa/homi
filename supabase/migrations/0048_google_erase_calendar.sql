-- Spec 013, T013 (AC-6.2; research R9): erasing a person's account removes what
-- Homi keeps about their Google Calendar for good, with its audit entries, as
-- 0043 does for their Google Drive.
--
-- One thing must outlive the erasure, for at most 24 hours: a connection whose
-- "Homi" calendar is still to be taken out of Google, with the access that
-- needs. It's marked, and `google.erase_removed_calendar` deletes it for good
-- as soon as the removal is over, whether it worked or Homi gave up.

-- Deletes these connections with their tokens, entries and audit entries.
-- Only for the two functions below: nobody may call it.
create function google.erase_calendars(connections uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  entries uuid[];
  tokens uuid[];
begin
  perform set_config('platform.erasing', 'on', true);

  with gone as (delete from google.calendar_entries e
                where e.connection_id = any(connections) returning e.id)
  select coalesce(array_agg(id), '{}') into entries from gone;

  with gone as (delete from google.calendar_tokens t
                where t.connection_id = any(connections) returning t.id)
  select coalesce(array_agg(id), '{}') into tokens from gone;

  delete from google.calendar_connections c where c.id = any(connections);

  delete from platform.audit_log a
  where (a.table_name = 'google.calendar_entries' and a.row_id = any(entries))
     or (a.table_name = 'google.calendar_tokens' and a.row_id = any(tokens))
     or (a.table_name = 'google.calendar_connections' and a.row_id = any(connections));

  perform set_config('platform.erasing', '', true);
end;
$$;

revoke all on function google.erase_calendars(uuid[]) from public, anon, authenticated, service_role;

-- The removal of an erased person's calendar is over: the last of it goes.
-- Does nothing for anyone else's connection, or while the removal is waiting.
create function google.erase_removed_calendar(connection uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not notifications.called_by_job() then
    raise exception 'Only the calendar removal erases what it kept'
      using errcode = 'insufficient_privilege';
  end if;
  if exists (select from google.calendar_connections c
             where c.id = erase_removed_calendar.connection
               and c.erase_when_removed and c.removal in ('done', 'gave_up')) then
    perform google.erase_calendars(array[erase_removed_calendar.connection]);
  end if;
end;
$$;

revoke all on function google.erase_removed_calendar(uuid) from public;
grant execute on function google.erase_removed_calendar(uuid) to service_role;

-- As in 0043, and now their Google Calendar too.
create or replace function google.erase_member(member uuid)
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
  sent uuid[];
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

  -- An active connection ends first, which marks its calendar for removal.
  perform google.end_calendar(erase_member.member, 'left');
  update google.calendar_connections c
  set erase_when_removed = true
  where c.member_id = erase_member.member and c.removal = 'pending';
  perform google.erase_calendars(array(
    select c.id from google.calendar_connections c
    where c.member_id = erase_member.member and c.removal is distinct from 'pending'));

  -- What was sent isn't needed to remove the calendar, so it goes at once.
  perform set_config('platform.erasing', 'on', true);
  with gone as (delete from google.calendar_entries e
                where e.member_id = erase_member.member returning e.id)
  select coalesce(array_agg(id), '{}') into sent from gone;
  delete from platform.audit_log a
  where a.table_name = 'google.calendar_entries' and a.row_id = any(sent);
  perform set_config('platform.erasing', '', true);
end;
$$;
