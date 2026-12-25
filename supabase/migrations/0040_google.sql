-- Spec 011, T001: the google schema (specs/011-sheets-export/data-model.md;
-- research R1, R4, R8, R9, R11).
--
-- Four household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete):
-- an adult's connection to their Google Drive, its encrypted token, the
-- spreadsheets Homi made for them, and every export or refresh. Every
-- reference to a member or to another row here is a composite key on
-- (house_id, id), so a row can never point into another house (decision #61).
--
-- On top of the house rule:
--   - connections, spreadsheets and runs have a restrictive own-member rule:
--     the house's other adults see neither the Google account nor the files;
--   - the token table has no grants to the signed-in role at all. A person's
--     own request reads and writes their own token through two functions
--     here, and the nightly job uses the service role;
--   - the audit log records that a token changed, never its value, and shows
--     these tables' history only to the person it belongs to.
--
-- The schema isn't exposed through Supabase's REST API (decision #34).
-- Also here: the `export` release switch, off. Nothing is visible in the app yet.

create schema google;
grant usage on schema google to authenticated, service_role;

-- ---- An adult's permission to use Homi's files in their Drive (AC-1.2) -----------------

create table google.drive_connections (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- The adult. A kid has no login, so the own-member rule never lets one in.
  member_id uuid not null,
  -- The connected Google account, shown on the export screen to this adult only.
  google_email text not null check (
    char_length(google_email) between 3 and 320 and google_email ~ '^[^\s@]+@[^\s@]+$'),
  connected_at timestamptz not null default now(),
  -- Null while it's active.
  ended_at timestamptz,
  ended_reason text check (ended_reason in ('disconnected', 'left', 'removed', 'access_lost')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  -- So a spreadsheet can only point at its own adult's connection.
  unique (house_id, member_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint ended_together check ((ended_at is null) = (ended_reason is null))
);

-- One active connection per adult. Connecting again after an end is a new row.
create unique index drive_connections_one_active
  on google.drive_connections (member_id) where ended_at is null and deleted_at is null;

-- ---- The connection's encrypted token (R4) ------------------------------------------------

create table google.drive_tokens (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  connection_id uuid not null unique,
  -- Encrypted by Homi's server: key version (1 byte), IV (12), tag (16),
  -- ciphertext. Null once the connection ended.
  secret bytea check (octet_length(secret) between 30 and 4096),
  -- When the secret was emptied.
  cleared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, connection_id) references google.drive_connections (house_id, id),
  constraint cleared_when_empty check ((secret is null) = (cleared_at is not null))
);

-- ---- Spreadsheets Homi made (AC-1.4) --------------------------------------------------------

create table google.spreadsheets (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- The Google account it lives in.
  connection_id uuid not null,
  -- Google's id; the spreadsheet's address is built from it.
  google_file_id text not null check (google_file_id ~ '^[A-Za-z0-9_-]{20,100}$'),
  -- The adult's language when it was made; refreshes keep it.
  language text not null check (language in ('he', 'en')),
  keep_up_to_date boolean not null default false,
  -- The last successful export or refresh.
  last_refreshed_at timestamptz,
  last_result text not null default 'ok'
    check (last_result in ('ok', 'temporary_failure', 'gone', 'access_lost')),
  -- Nights in a row without success; the third one tells the adult (AC-4.3).
  failed_nights smallint not null default 0 check (failed_nights between 0 and 3),
  -- When Homi itself turned "Keep it up to date" off (AC-4.1, AC-4.2).
  stopped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  foreign key (house_id, member_id, connection_id)
    references google.drive_connections (house_id, member_id, id),
  constraint stopped_is_off check (stopped_at is null or not keep_up_to_date)
);

-- One spreadsheet kept up to date per adult, not per house (AC-3.6).
create unique index spreadsheets_one_kept
  on google.spreadsheets (member_id) where keep_up_to_date and deleted_at is null;
-- The latest one of a connection.
create index spreadsheets_latest
  on google.spreadsheets (connection_id, created_at desc) where deleted_at is null;

-- ---- Exports and refreshes (AC-1.7, AC-3.7) ---------------------------------------------------

create table google.export_runs (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- Null until an export has made one.
  spreadsheet_id uuid,
  kind text not null check (kind in ('export', 'refresh')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result text not null default 'running'
    check (result in ('running', 'ok', 'temporary_failure', 'gone', 'access_lost', 'failed')),
  -- How many month tabs were written.
  months smallint check (months >= 0),
  -- A short code ("timeout", "storage_quota_exceeded"), never Google's own text.
  error_code text check (error_code ~ '^[a-z0-9_]{1,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  foreign key (house_id, spreadsheet_id) references google.spreadsheets (house_id, id),
  constraint finished_when_not_running check ((result = 'running') = (finished_at is null))
);

-- One run at a time per adult (R8).
create unique index export_runs_one_running
  on google.export_runs (member_id) where result = 'running' and deleted_at is null;
-- A spreadsheet's last try.
create index export_runs_by_spreadsheet
  on google.export_runs (spreadsheet_id, started_at desc);

-- ---- The house rule, and only the person --------------------------------------------------------

select platform.enable_household_table('google.drive_connections');
select platform.enable_household_table('google.drive_tokens');
select platform.enable_household_table('google.spreadsheets');
select platform.enable_household_table('google.export_runs');

-- Restrictive: the house rule and this one must both allow it, as
-- notifications' own tables have (spec 008, R10).
do $$
declare
  t text;
begin
  foreach t in array array['drive_connections', 'spreadsheets', 'export_runs'] loop
    execute format(
      'create policy own_member_select on google.%I as restrictive for select to authenticated using (member_id = platform.current_member_id())',
      t);
    execute format(
      'create policy own_member_insert on google.%I as restrictive for insert to authenticated with check (member_id = platform.current_member_id())',
      t);
    execute format(
      'create policy own_member_update on google.%I as restrictive for update to authenticated using (member_id = platform.current_member_id()) with check (member_id = platform.current_member_id())',
      t);
  end loop;
end;
$$;

-- No signed-in person reads or writes the token table directly, not even
-- their own row (AC-6.6).
revoke all on google.drive_tokens from authenticated, anon;

-- ---- The audit log: that a token changed, never the token (R4) -----------------------------------

-- platform.write_audit_log's entry, with "[secret]" in place of the value.
-- An emptied secret stays null, so the log still shows when it was emptied.
create function google.write_token_audit()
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
  values (new.house_id, 'google.drive_tokens', new.id, kind, before_values, after_values,
          platform.current_member_id());
  return null;
end;
$$;

revoke all on function google.write_token_audit() from public;

drop trigger write_audit_log on google.drive_tokens;
create trigger write_audit_log
  after insert or update on google.drive_tokens
  for each row execute function google.write_token_audit();

-- Whether an audited google row belongs to the signed-in member, so the
-- house's other adults can't read a Google address or a file's id in the
-- history (as notifications.is_own_row; spec 008, R10). A token's entries
-- are for nobody.
create function google.is_own_row(table_name text, row_id uuid)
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
    else false
  end;
end;
$$;

revoke all on function google.is_own_row(text, uuid) from public;
grant execute on function google.is_own_row(text, uuid) to authenticated;

create policy audit_log_google_own on platform.audit_log
  as restrictive
  for select to authenticated
  using (table_name not like 'google.%' or google.is_own_row(table_name, row_id));

-- ---- A person's own token (R4) ---------------------------------------------------------------------

-- The caller's own active connection's encrypted token, in their current
-- house, or null. Homi's server decrypts it; the key is never in the database.
create function google.my_drive_token()
returns bytea
language sql
stable
security definer
set search_path = ''
as $$
  select t.secret
  from google.drive_connections c
  join google.drive_tokens t on t.connection_id = c.id and t.house_id = c.house_id
  where c.member_id = platform.current_member_id()
    and c.ended_at is null
    and c.deleted_at is null
    and t.deleted_at is null;
$$;

revoke all on function google.my_drive_token() from public;
grant execute on function google.my_drive_token() to authenticated;

-- Saves the encrypted token of the caller's own active connection, or
-- empties it (null) on any connection of theirs, an ended one included.
create function google.save_drive_token(connection uuid, secret bytea)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := platform.current_member_id();
  house uuid;
  ended timestamptz;
begin
  select c.house_id, c.ended_at into house, ended
  from google.drive_connections c
  where c.id = save_drive_token.connection and c.member_id = me and c.deleted_at is null;
  if house is null then
    raise exception 'Not the caller''s own connection' using errcode = 'insufficient_privilege';
  end if;
  if ended is not null and save_drive_token.secret is not null then
    raise exception 'An ended connection keeps no token' using errcode = 'check_violation';
  end if;
  insert into google.drive_tokens as t (house_id, connection_id, secret, cleared_at)
  values (house, save_drive_token.connection, save_drive_token.secret,
          case when save_drive_token.secret is null then now() end)
  on conflict (connection_id) do update
    set secret = excluded.secret,
        cleared_at = case when excluded.secret is null then coalesce(t.cleared_at, now()) end;
end;
$$;

revoke all on function google.save_drive_token(uuid, bytea) from public;
grant execute on function google.save_drive_token(uuid, bytea) to authenticated;

-- ---- Leaving or being removed (R11, AC-6.3) ----------------------------------------------------------

-- Ends the member's connection, empties its token and turns "Keep it up to
-- date" off. Called in the same transaction as the leave or the removal,
-- before it: by the person themself, or by an admin of their house, who
-- can't touch another person's rows directly.
create function google.release_member(member uuid)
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
end;
$$;

revoke all on function google.release_member(uuid) from public;
grant execute on function google.release_member(uuid) to authenticated;

-- ---- Release switch -------------------------------------------------------------------------------------

insert into platform.release_switches (feature) values ('export') on conflict do nothing;
