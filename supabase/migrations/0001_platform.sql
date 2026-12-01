-- Spec 001, T013: the platform schema (data-model.md "platform"; research R10, R11).
--
-- Every household table gets its data rules from one call in its migration:
--   select platform.enable_household_table('<schema>.<table>');
-- which turns on row-level security (members see and change only their own
-- house's rows), blocks physical deletes, stamps who changed what, and writes
-- every insert, update, soft delete and restore to platform.audit_log.
--
-- The member lookups below read identity.houses and identity.members, which
-- arrive in 0002_identity.sql. PL/pgSQL checks those names only when a
-- function runs, so they can be defined first.

create schema platform;
grant usage on schema platform to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------

-- The signed-in user's active member (not removed, not deleted), or null
-- (signed out, no house, or a system job using the service role).
create function platform.current_member_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (
    select m.id
    from identity.members m
    where m.user_id = auth.uid()
      and m.removed_at is null
      and m.deleted_at is null
    limit 1
  );
end;
$$;

-- True when the signed-in user is an active member of the given house.
-- Used by every household table's row-level security policies.
create function platform.is_member_of(house uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1
    from identity.members m
    where m.user_id = auth.uid()
      and m.house_id = house
      and m.removed_at is null
      and m.deleted_at is null
  );
end;
$$;

-- True when the house itself has been soft-deleted.
create function platform.house_is_deleted(house uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (
    select 1 from identity.houses h where h.id = house and h.deleted_at is not null
  );
end;
$$;

revoke all on function platform.current_member_id() from public;
revoke all on function platform.is_member_of(uuid) from public;
revoke all on function platform.house_is_deleted(uuid) from public;
grant execute on function platform.current_member_id() to authenticated, service_role;
grant execute on function platform.is_member_of(uuid) to authenticated, service_role;
grant execute on function platform.house_is_deleted(uuid) to authenticated, service_role;

-- The house a row belongs to: its house_id, or for identity.houses its own id.
create function platform.row_house_id(row_data jsonb, table_schema text, table_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when table_schema = 'identity' and table_name = 'houses' then (row_data ->> 'id')::uuid
    else (row_data ->> 'house_id')::uuid
  end;
$$;

-- ---------------------------------------------------------------------------
-- Audit log: append-only record of every change to household data
-- ---------------------------------------------------------------------------

create table platform.audit_log (
  id bigint generated always as identity primary key,
  house_id uuid not null,
  table_name text not null,
  row_id uuid not null,
  action text not null check (action in ('insert', 'update', 'soft_delete', 'restore')),
  before jsonb,
  after jsonb,
  actor_member_id uuid,
  at timestamptz not null default now()
);
create index audit_log_house_at on platform.audit_log (house_id, at desc);
create index audit_log_row on platform.audit_log (table_name, row_id);

alter table platform.audit_log enable row level security;
revoke all on platform.audit_log from anon, authenticated, service_role;
-- Members can read their own house's history (for later "who changed what" views).
grant select on platform.audit_log to authenticated, service_role;
create policy audit_log_select on platform.audit_log
  for select to authenticated
  using (platform.is_member_of(house_id));

-- Append-only, for every role, the database owner included.
create function platform.block_audit_log_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'platform.audit_log is append-only: entries can''t be changed or removed'
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_log_append_only
  before update or delete on platform.audit_log
  for each row execute function platform.block_audit_log_changes();
create trigger audit_log_no_truncate
  before truncate on platform.audit_log
  for each statement execute function platform.block_audit_log_changes();

-- ---------------------------------------------------------------------------
-- Release switches (research R11): read by the app, changed only from the
-- Supabase dashboard
-- ---------------------------------------------------------------------------

create table platform.release_switches (
  feature text primary key,
  enabled_in_production boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table platform.release_switches enable row level security;
revoke all on platform.release_switches from anon, authenticated, service_role;
grant select on platform.release_switches to authenticated, service_role;
create policy release_switches_select on platform.release_switches
  for select to authenticated
  using (true);

create function platform.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger release_switches_touch
  before update on platform.release_switches
  for each row execute function platform.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Job runs: last run of each scheduled job, written by jobs (service role)
-- ---------------------------------------------------------------------------

create table platform.job_runs (
  job text primary key,
  last_started_at timestamptz,
  last_finished_at timestamptz,
  last_status text check (last_status in ('ok', 'error'))
);

alter table platform.job_runs enable row level security;
revoke all on platform.job_runs from anon, authenticated, service_role;
grant select, insert, update on platform.job_runs to service_role;

-- ---------------------------------------------------------------------------
-- Household table triggers
-- ---------------------------------------------------------------------------

-- Before insert or update: the database, not the client, says who and when.
-- Client-supplied created_*/updated_*/deleted_by values are overwritten.
-- Restoring a row (clearing deleted_at) is refused while its house is
-- soft-deleted; restoring the house itself is allowed.
create function platform.stamp_audit_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  member uuid := platform.current_member_id();
  is_houses boolean := tg_table_schema = 'identity' and tg_table_name = 'houses';
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := member;
    new.updated_at := new.created_at;
    new.updated_by := member;
    new.deleted_by := case when new.deleted_at is null then null else member end;
    return new;
  end if;

  if old.deleted_at is not null and new.deleted_at is null and not is_houses
     and platform.house_is_deleted(platform.row_house_id(to_jsonb(new), tg_table_schema, tg_table_name)) then
    raise exception 'This can''t be restored while its house is deleted. Restore the house first.'
      using errcode = 'check_violation';
  end if;

  new.created_at := old.created_at;
  new.created_by := old.created_by;
  new.updated_at := now();
  new.updated_by := member;
  if new.deleted_at is distinct from old.deleted_at then
    new.deleted_by := case when new.deleted_at is null then null else member end;
  else
    new.deleted_by := old.deleted_by;
  end if;
  return new;
end;
$$;

-- Before delete (and truncate): nothing is ever physically deleted.
create function platform.block_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Rows in %.% are never deleted. Set deleted_at instead (soft delete).',
    tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

-- After insert or update: one audit entry with the changed columns only.
-- deleted_at null → value is a soft delete, value → null a restore. An update
-- that changes nothing (apart from updated_at/updated_by) isn't logged.
create function platform.write_audit_log()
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

  insert into platform.audit_log (house_id, table_name, row_id, action, before, after, actor_member_id)
  values (
    platform.row_house_id(new_row, tg_table_schema, tg_table_name),
    tg_table_schema || '.' || tg_table_name,
    (new_row ->> 'id')::uuid,
    kind,
    before_values,
    after_values,
    platform.current_member_id()
  );
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- enable_household_table: one call per household table, in its migration
-- ---------------------------------------------------------------------------

create function platform.enable_household_table(t regclass)
returns void
language plpgsql
set search_path = ''
as $$
declare
  is_houses boolean := t = to_regclass('identity.houses');
  house_column text := case when is_houses then 'id' else 'house_id' end;
begin
  execute format('alter table %s enable row level security', t);

  -- Members of the row's house can read, add and change rows (deleted ones
  -- included, so they can be restored). There is no delete policy at all.
  execute format(
    'create policy household_select on %s for select to authenticated using (platform.is_member_of(%I))',
    t, house_column);
  execute format(
    'create policy household_insert on %s for insert to authenticated with check (platform.is_member_of(%I))',
    t, house_column);
  execute format(
    'create policy household_update on %s for update to authenticated using (platform.is_member_of(%I)) with check (platform.is_member_of(%I))',
    t, house_column, house_column);

  execute format('revoke all on %s from anon', t);
  execute format('revoke delete, truncate on %s from authenticated, service_role', t);
  execute format('grant select, insert, update on %s to authenticated, service_role', t);

  execute format(
    'create trigger stamp_audit_columns before insert or update on %s for each row execute function platform.stamp_audit_columns()',
    t);
  execute format(
    'create trigger block_hard_delete before delete on %s for each row execute function platform.block_hard_delete()',
    t);
  execute format(
    'create trigger block_truncate before truncate on %s for each statement execute function platform.block_hard_delete()',
    t);
  execute format(
    'create trigger write_audit_log after insert or update on %s for each row execute function platform.write_audit_log()',
    t);
end;
$$;

-- Migrations only: no app role may call it.
revoke all on function platform.enable_household_table(regclass) from public;
