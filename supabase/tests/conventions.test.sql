-- Spec 001, T015: the household-table convention check (AC-5.4, FR-026,
-- FR-027; research R10).
--
-- Every table in a household schema must have: house_id (except
-- identity.houses, where id is the house), the audit and soft-delete columns,
-- row-level security with the standard policies and no delete policy, no
-- delete permission for the app, and the platform triggers. Money is stored
-- as whole agorot: no numeric/real/double precision columns, and every
-- *_agorot column is bigint.
--
-- The easiest way to pass is one line in the table's migration:
--   select platform.enable_household_table('<schema>.<table>');
begin;
select plan(4);

-- Every problem with one table, in plain words. Empty when it's compliant.
create function pg_temp.convention_problems(t regclass)
returns setof text
language plpgsql
as $$
declare
  is_houses boolean := t = to_regclass('identity.houses');
  required record;
  trigger_name text;
  bad record;
begin
  for required in
    select * from (values
      ('id', 'uuid', true),
      ('house_id', 'uuid', true),
      ('created_at', 'timestamp with time zone', true),
      ('updated_at', 'timestamp with time zone', true),
      ('created_by', 'uuid', false),
      ('updated_by', 'uuid', false),
      ('deleted_at', 'timestamp with time zone', false),
      ('deleted_by', 'uuid', false)
    ) as c(name, type, not_null)
  loop
    continue when is_houses and required.name = 'house_id';
    if not exists (
      select 1 from pg_attribute a
      where a.attrelid = t and a.attname = required.name and not a.attisdropped
        and format_type(a.atttypid, a.atttypmod) = required.type
        and (a.attnotnull or not required.not_null)
    ) then
      return next format('missing column %s %s%s', required.name, required.type,
        case when required.not_null then ' not null' else '' end);
    end if;
  end loop;

  if not (select relrowsecurity from pg_class where oid = t) then
    return next 'row-level security is off';
  end if;

  for trigger_name in select unnest(array['household_select', 'household_insert', 'household_update']) loop
    if not exists (select 1 from pg_policy where polrelid = t and polname = trigger_name) then
      return next format('missing policy %s', trigger_name);
    end if;
  end loop;
  if exists (select 1 from pg_policy where polrelid = t and polcmd in ('d', '*')) then
    return next 'has a delete (or all-commands) policy';
  end if;
  if has_table_privilege('authenticated', t, 'delete') then
    return next 'the app role (authenticated) may delete';
  end if;

  for trigger_name in select unnest(array['stamp_audit_columns', 'block_hard_delete', 'block_truncate', 'write_audit_log']) loop
    if not exists (
      select 1 from pg_trigger tr
      join pg_proc p on p.oid = tr.tgfoid
      join pg_namespace n on n.oid = p.pronamespace
      where tr.tgrelid = t and not tr.tgisinternal and tr.tgenabled <> 'D'
        -- Two exceptions by name (spec 011, research R4; spec 013, research R10):
        -- the token tables' audit trigger is their own, which logs "[secret]"
        -- instead of the value.
        and case
          when t in (to_regclass('google.drive_tokens'), to_regclass('google.calendar_tokens'))
               and trigger_name = 'write_audit_log' then
            n.nspname = 'google' and p.proname = 'write_token_audit'
          -- And a third (spec 016, research R9): a message's words, which the log leaves out.
          when t = to_regclass('assistant.open_questions') and trigger_name = 'write_audit_log' then
            n.nspname = 'assistant' and p.proname = 'write_question_audit'
          else
            n.nspname = 'platform' and p.proname = case trigger_name
              when 'block_truncate' then 'block_hard_delete' else trigger_name end
        end
        and tr.tgname = trigger_name
    ) then
      return next format('missing trigger %s', trigger_name);
    end if;
  end loop;

  for bad in
    select a.attname, format_type(a.atttypid, a.atttypmod) as type
    from pg_attribute a
    where a.attrelid = t and a.attnum > 0 and not a.attisdropped
      and (a.atttypid in ('numeric'::regtype, 'real'::regtype, 'double precision'::regtype)
           or (a.attname like '%\_agorot' and a.atttypid <> 'bigint'::regtype))
  loop
    return next format('column %s is %s: money is whole agorot in a bigint column', bad.attname, bad.type);
  end loop;
end;
$$;

-- Every table in the household schemas that exist so far.
create view pg_temp.household_tables as
  select c.oid::regclass as t
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('identity', 'tasks', 'finance', 'shopping', 'documents', 'notifications', 'google', 'assistant')
    and c.relkind in ('r', 'p');

select ok((select count(*) from pg_temp.household_tables) >= 2,
  'the check sees the household tables (identity.houses and identity.members at least)');

-- The real check. On failure, the diagnostics list "<table>: <problem>".
select is_empty(
  $$ select h.t::text || ': ' || p
     from pg_temp.household_tables h
     cross join lateral pg_temp.convention_problems(h.t) p $$,
  'AC-5.4 every household table follows the conventions');

-- ---- Self-test: the check catches a table that breaks the rules ----------------

create table identity.convention_fixture (
  id uuid primary key default gen_random_uuid(),
  amount numeric,
  total_agorot integer
);

select set_eq(
  $$ select p from pg_temp.convention_problems('identity.convention_fixture') p $$,
  array[
    'missing column house_id uuid not null',
    'missing column created_at timestamp with time zone not null',
    'missing column updated_at timestamp with time zone not null',
    'missing column created_by uuid',
    'missing column updated_by uuid',
    'missing column deleted_at timestamp with time zone',
    'missing column deleted_by uuid',
    'row-level security is off',
    'missing policy household_select',
    'missing policy household_insert',
    'missing policy household_update',
    'missing trigger stamp_audit_columns',
    'missing trigger block_hard_delete',
    'missing trigger block_truncate',
    'missing trigger write_audit_log',
    'column amount is numeric: money is whole agorot in a bigint column',
    'column total_agorot is integer: money is whole agorot in a bigint column'
  ],
  'AC-5.4 the check reports every problem of a table that ignores the conventions');

select ok(
  exists (
    select 1 from pg_temp.household_tables h
    cross join lateral pg_temp.convention_problems(h.t) p
    where h.t = 'identity.convention_fixture'::regclass
  ),
  'AC-5.4 the real check would fail, naming the table');

select * from finish();
rollback;
