-- Spec 013, T001: Google Calendar sync (specs/013-calendar-sync/data-model.md;
-- research R2, R4, R5, R9, R10).
--
-- Three household tables in the google schema: an adult's permission for Homi
-- to keep a "Homi" calendar of its own in their Google account, its encrypted
-- token, and what was sent to that calendar. They're separate from the
-- export's tables (0040), so neither connection touches the other (AC-6.5).
--
-- Stricter than the house rule:
--   - an adult reads only their own connection and entries, and no signed-in
--     person writes them directly: connecting and disconnecting go through the
--     functions here, and the sync writes as the service role;
--   - the token table has no grants to the signed-in role at all.
--
-- Also here: the `calendar` release switch, off. Nothing is visible in the app yet.

-- ---- An adult's permission to keep a calendar in their Google account ---------------------

create table google.calendar_connections (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- The connected Google account, shown to this adult only.
  google_email text not null check (
    char_length(google_email) between 3 and 320 and google_email ~ '^[^\s@]+@[^\s@]+$'),
  connected_at timestamptz not null default now(),
  -- The day they connected, in house time: nothing earlier is added (AC-1.4).
  syncs_from date not null,
  -- Google's id of the "Homi" calendar; null until it's made.
  calendar_id text check (char_length(calendar_id) <= 300 and calendar_id ~ '^[^\s/?#]+$'),
  -- The last complete sync, and what it matched (research R3).
  last_synced_at timestamptz,
  synced_fingerprint text check (char_length(synced_fingerprint) between 1 and 128),
  -- The first failure in a row; null when the last sync worked.
  failing_since timestamptz,
  -- When the adult was told of this outage.
  told_at timestamptz,
  -- A short code ("timeout", "http_503"), never Google's own text.
  last_error text check (last_error ~ '^[a-z0-9_]{1,40}$'),
  -- A sync or a removal is going until then (research R4).
  claimed_until timestamptz,
  -- Null while it's active.
  ended_at timestamptz,
  ended_reason text check (ended_reason in (
    'disconnected', 'replaced', 'left', 'removed', 'house_deleted', 'access_lost', 'calendar_gone')),
  -- Removing the calendar from Google afterwards; null when there's none to remove.
  removal text check (removal in ('pending', 'done', 'gave_up')),
  removal_until timestamptz,
  -- The person erased their account: delete this row once the removal is over (research R9).
  erase_when_removed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  -- So an entry can only point at its own adult's connection.
  unique (house_id, member_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint calendar_ended_together check ((ended_at is null) = (ended_reason is null)),
  constraint told_while_failing check (told_at is null or failing_since is not null),
  -- With the access or the calendar gone, there's nothing Homi could remove.
  constraint removal_after_the_end check (
    removal is null
    or (ended_at is not null and ended_reason not in ('access_lost', 'calendar_gone'))),
  constraint removal_until_while_pending check (
    (removal is not distinct from 'pending') = (removal_until is not null)),
  constraint erase_after_a_removal check (not erase_when_removed or removal is not null)
);

-- One active connection per adult. Connecting again after an end is a new row.
create unique index calendar_connections_one_active
  on google.calendar_connections (member_id) where ended_at is null and deleted_at is null;
-- What the job looks for: calendars still to be removed.
create index calendar_connections_to_remove
  on google.calendar_connections (removal_until) where removal = 'pending';

-- ---- The connection's encrypted token (research R10) ----------------------------------------

create table google.calendar_tokens (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  connection_id uuid not null unique,
  -- Encrypted by Homi's server: key version (1 byte), IV (12), tag (16),
  -- ciphertext. Null once Homi forgot the access.
  secret bytea check (octet_length(secret) between 30 and 4096),
  cleared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, connection_id) references google.calendar_connections (house_id, id),
  constraint calendar_cleared_when_empty check ((secret is null) = (cleared_at is not null))
);

-- ---- What was sent to the calendar (research R3, R5) ------------------------------------------

create table google.calendar_entries (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  connection_id uuid not null,
  -- The appointment or event. A plain id: foreign keys don't cross modules.
  source_type text not null check (source_type in ('task', 'event')),
  source_id uuid not null,
  -- Homi's own random id for the entry, saved before Google is called.
  google_event_id text not null check (google_event_id ~ '^[0-9a-f]{32}$'),
  -- The last day sent, to find entries now in the past that must be kept.
  last_day date not null,
  -- A hash of what Google confirmed; null while its answer isn't known.
  sent_hash text check (sent_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id, connection_id)
    references google.calendar_connections (house_id, member_id, id)
);

-- One live entry per thing. One that's needed again later is a new row.
create unique index calendar_entries_one_live
  on google.calendar_entries (connection_id, source_type, source_id) where deleted_at is null;

-- ---- The house rule, and only the person --------------------------------------------------------

select platform.enable_household_table('google.calendar_connections');
select platform.enable_household_table('google.calendar_tokens');
select platform.enable_household_table('google.calendar_entries');

-- Restrictive: the house rule and this one must both allow it, as in 0040.
create policy own_member_select on google.calendar_connections
  as restrictive for select to authenticated
  using (member_id = platform.current_member_id());
create policy own_member_select on google.calendar_entries
  as restrictive for select to authenticated
  using (member_id = platform.current_member_id());

-- No signed-in person writes any of them directly, and nobody reads a token.
revoke insert, update on google.calendar_connections, google.calendar_entries from authenticated;
revoke all on google.calendar_tokens from authenticated, anon;

-- ---- The audit log --------------------------------------------------------------------------------

-- As in 0040, except that the table's name comes from the trigger, so both
-- token tables can use it.
create or replace function google.write_token_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_row jsonb := to_jsonb(new);
  old_row jsonb;
  before_values jsonb;
  after_values jsonb;
  kind text;
begin
  if tg_op = 'INSERT' then
    kind := 'insert';
    after_values := new_row;
  else
    old_row := to_jsonb(old);
    select
      jsonb_object_agg(n.key, old_row -> n.key),
      jsonb_object_agg(n.key, n.value)
    into before_values, after_values
    from jsonb_each(new_row) n
    where n.key not in ('updated_at', 'updated_by')
      and n.value is distinct from old_row -> n.key;

    if after_values is null then
      return null;
    end if;

    kind := case
      when old.deleted_at is null and new.deleted_at is not null then 'soft_delete'
      when old.deleted_at is not null and new.deleted_at is null then 'restore'
      else 'update'
    end;
  end if;

  if before_values ->> 'secret' is not null then
    before_values := jsonb_set(before_values, '{secret}', '"[secret]"'::jsonb);
  end if;
  if after_values ->> 'secret' is not null then
    after_values := jsonb_set(after_values, '{secret}', '"[secret]"'::jsonb);
  end if;

  insert into platform.audit_log (house_id, table_name, row_id, action, before, after, actor_member_id)
  values (new.house_id, tg_table_schema || '.' || tg_table_name, new.id, kind, before_values,
          after_values, platform.current_member_id());
  return null;
end;
$$;

drop trigger write_audit_log on google.calendar_tokens;
create trigger write_audit_log
  after insert or update on google.calendar_tokens
  for each row execute function google.write_token_audit();

-- As in 0040, with the calendar's two readable tables. A token's history is
-- still for nobody.
create or replace function google.is_own_row(table_name text, row_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := platform.current_member_id();
begin
  if me is null then
    return false;
  end if;
  return case table_name
    when 'google.drive_connections' then
      exists (select 1 from google.drive_connections r where r.id = row_id and r.member_id = me)
    when 'google.spreadsheets' then
      exists (select 1 from google.spreadsheets r where r.id = row_id and r.member_id = me)
    when 'google.export_runs' then
      exists (select 1 from google.export_runs r where r.id = row_id and r.member_id = me)
    when 'google.calendar_connections' then
      exists (select 1 from google.calendar_connections r where r.id = row_id and r.member_id = me)
    when 'google.calendar_entries' then
      exists (select 1 from google.calendar_entries r where r.id = row_id and r.member_id = me)
    else false
  end;
end;
$$;

-- ---- Ending a connection (research R9) ----------------------------------------------------------------

-- Everything that starts or ends a member's calendar connection first takes
-- this lock, held until its transaction ends, so two at once wait for each
-- other. For the functions below only.
create function google.lock_calendar(member uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('google.calendar:' || member::text, 0));
$$;

revoke all on function google.lock_calendar(uuid) from public;

-- Ends the member's active connection, which stops the sync at once. When a
-- calendar was made, or is being made by a sync that's going, it's marked for
-- removal and the token stays for that alone, for 24 hours at most. Otherwise
-- the token is emptied now. For the functions below only: each checks its caller.
create function google.end_calendar(member uuid, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ended uuid;
  removing boolean;
begin
  perform google.lock_calendar(end_calendar.member);

  update google.calendar_connections c
  set ended_at = now(),
      ended_reason = end_calendar.reason,
      removal = case when c.calendar_id is not null or c.claimed_until > now() then 'pending' end,
      removal_until = case when c.calendar_id is not null or c.claimed_until > now()
                           then now() + interval '24 hours' end
  where c.member_id = end_calendar.member and c.ended_at is null and c.deleted_at is null
  returning c.id, c.removal is not null into ended, removing;

  if ended is not null and not removing then
    update google.calendar_tokens t
    set secret = null, cleared_at = now()
    where t.connection_id = ended and t.secret is not null;
  end if;
end;
$$;

revoke all on function google.end_calendar(uuid, text) from public;

-- ---- Connecting and disconnecting (research R2) ----------------------------------------------------------

-- The signed-in adult, once it's their turn: two connects of one person wait
-- for each other here, and one who was removed while waiting is refused.
create function google.my_turn_to_connect()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := platform.current_member_id();
begin
  if me is not null then
    perform google.lock_calendar(me);
  end if;
  if me is null
     or platform.current_member_id() is distinct from me
     or not exists (select 1 from identity.members m where m.id = me and m.role <> 'kid') then
    raise exception 'Only an adult of a house connects a calendar'
      using errcode = 'insufficient_privilege';
  end if;
  return me;
end;
$$;

revoke all on function google.my_turn_to_connect() from public;

-- Which connection the caller's new token is for, before it's encrypted for
-- that one alone: their active one if it's the same Google account, otherwise
-- a new id. Call google.connect_calendar next, in the same transaction.
create function google.calendar_connection_for(google_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := google.my_turn_to_connect();
  active uuid;
begin
  select c.id into active
  from google.calendar_connections c
  where c.member_id = me and c.ended_at is null and c.deleted_at is null
    and lower(c.google_email) = lower(calendar_connection_for.google_email);
  return coalesce(active, gen_random_uuid());
end;
$$;

revoke all on function google.calendar_connection_for(text) from public;
grant execute on function google.calendar_connection_for(text) to authenticated;

-- Saves the caller's connection with its encrypted token.
--   - The same account again: the connection and its calendar stay, the new
--     token replaces the old one, and earlier failures no longer count.
--   - Another account: the old connection ends as `replaced`, and a new one starts.
create function google.connect_calendar(connection uuid, google_email text, secret bytea)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := google.my_turn_to_connect();
  house uuid;
  zone text;
  active uuid;
  same_account boolean;
begin
  if connect_calendar.secret is null then
    raise exception 'A connection needs its token' using errcode = 'check_violation';
  end if;

  select c.id, lower(c.google_email) = lower(connect_calendar.google_email)
  into active, same_account
  from google.calendar_connections c
  where c.member_id = me and c.ended_at is null and c.deleted_at is null;

  if active is not null and same_account then
    -- The token was encrypted for `connection`: on another row it wouldn't open.
    if active <> connect_calendar.connection then
      raise exception 'Not the caller''s active connection' using errcode = 'insufficient_privilege';
    end if;
    update google.calendar_connections c
    set failing_since = null, told_at = null, last_error = null
    where c.id = active;
    update google.calendar_tokens t
    set secret = connect_calendar.secret, cleared_at = null
    where t.connection_id = active;
    return;
  end if;

  perform google.end_calendar(me, 'replaced');

  select m.house_id, h.time_zone into house, zone
  from identity.members m
  join identity.houses h on h.id = m.house_id
  where m.id = me;
  insert into google.calendar_connections (id, house_id, member_id, google_email, syncs_from)
  values (connect_calendar.connection, house, me, connect_calendar.google_email,
          (now() at time zone zone)::date);
  insert into google.calendar_tokens (house_id, connection_id, secret)
  values (house, connect_calendar.connection, connect_calendar.secret);
end;
$$;

revoke all on function google.connect_calendar(uuid, text, bytea) from public;
grant execute on function google.connect_calendar(uuid, text, bytea) to authenticated;

-- "Disconnect Google Calendar", for the caller's own. Without a connection
-- there's nothing to do.
create function google.disconnect_calendar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := platform.current_member_id();
begin
  if me is null then
    raise exception 'Only a member of a house disconnects a calendar'
      using errcode = 'insufficient_privilege';
  end if;
  perform google.end_calendar(me, 'disconnected');
end;
$$;

revoke all on function google.disconnect_calendar() from public;
grant execute on function google.disconnect_calendar() to authenticated;

-- ---- Leaving, being removed, and deleting the house (AC-6.2) ------------------------------------------------

-- As in 0040, and now the calendar connection ends too.
create or replace function google.release_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  house uuid;
  me uuid := platform.current_member_id();
begin
  select m.house_id into house from identity.members m where m.id = release_member.member;
  -- `is true`: a caller who is no member has a null id, which must refuse.
  if house is null
     or not ((release_member.member = me) is true or identity.is_admin_of(house)) then
    raise exception 'Only an admin of the house, or the member themself'
      using errcode = 'insufficient_privilege';
  end if;

  update google.spreadsheets s
  set keep_up_to_date = false
  where s.member_id = release_member.member and s.keep_up_to_date;

  update google.drive_tokens t
  set secret = null, cleared_at = now()
  from google.drive_connections c
  where c.id = t.connection_id and c.member_id = release_member.member and t.secret is not null;

  update google.drive_connections c
  set ended_at = now(),
      ended_reason = case when release_member.member = me then 'left' else 'removed' end
  where c.member_id = release_member.member and c.ended_at is null;

  perform google.end_calendar(
    release_member.member,
    case when release_member.member = me then 'left' else 'removed' end);
end;
$$;

-- Ends every calendar connection of the caller's house. Called in the same
-- transaction as the house's deletion, before it, by its admin. It goes over
-- every adult, connected or not: each one's lock makes someone who is
-- connecting at this moment wait, and be refused once the house is gone.
create function google.release_house()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  house uuid;
  adult uuid;
begin
  select m.house_id into house
  from identity.members m where m.id = platform.current_member_id();
  if house is null or identity.is_admin_of(house) is not true then
    raise exception 'Only an admin of the house' using errcode = 'insufficient_privilege';
  end if;

  for adult in
    select m.id from identity.members m
    where m.house_id = house and m.role <> 'kid' and m.removed_at is null
    -- Always in the same order, so two of these can't block one another.
    order by m.id
  loop
    perform google.end_calendar(adult, 'house_deleted');
  end loop;
end;
$$;

revoke all on function google.release_house() from public;
grant execute on function google.release_house() to authenticated;

-- ---- Release switch ---------------------------------------------------------------------------------------------

insert into platform.release_switches (feature) values ('calendar') on conflict do nothing;
