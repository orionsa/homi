-- Spec 016, T003: the assistant schema (specs/016-telegram-assistant/data-model.md;
-- research R6 to R12).
--
-- Six household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete):
-- whether a house uses the assistant, whose Telegram account is whose, the
-- one-time links that connect them, the messages handled, what each added, and
-- the question a person was asked. Every reference to a member or to another
-- row here is a composite key on (house_id, id) (decision #61).
--
-- On top of the house rule:
--   - only an admin turns the assistant on or off;
--   - everything else is the person's own: the house's other adults see
--     neither their Telegram account nor that they wrote, in the tables or in
--     the audit log;
--   - a message's words are kept in one place, open_questions.waiting, for
--     under an hour, and never in the audit log.
--
-- The schema isn't exposed through Supabase's REST API (decision #34).
-- Also here: the `assistant` release switch, off.

create schema assistant;
grant usage on schema assistant to anon, authenticated, service_role;

-- ---- Whether the house uses it (AC-1.1, AC-1.2) ---------------------------------------------

create table assistant.house_settings (
  id uuid primary key default gen_random_uuid(),
  -- One row per house; no row means off.
  house_id uuid not null unique references identity.houses (id),
  is_on boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id)
);

-- ---- Whose Telegram account is whose (AC-1.4 to AC-1.8) ---------------------------------------

create table assistant.telegram_links (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- Telegram's number for the account.
  telegram_user_id bigint not null check (telegram_user_id > 0),
  -- "@username", or the first name; shown on the person's own profile only.
  telegram_name text not null check (char_length(telegram_name) between 1 and 100),
  linked_at timestamptz not null default now(),
  -- Null while it's live.
  ended_at timestamptz,
  ended_reason text check (
    ended_reason in ('disconnected', 'replaced', 'left', 'removed', 'house_deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint ended_together check ((ended_at is null) = (ended_reason is null))
);

-- One live link per member, and one per Telegram account across all houses.
create unique index telegram_links_one_per_member
  on assistant.telegram_links (member_id) where ended_at is null and deleted_at is null;
create unique index telegram_links_one_per_account
  on assistant.telegram_links (telegram_user_id) where ended_at is null and deleted_at is null;

-- ---- The one-time links (research R8) ------------------------------------------------------------

create table assistant.connect_links (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- SHA-256 of the code. The code itself is never stored.
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint short_lived check (expires_at <= created_at + interval '10 minutes')
);

create index connect_links_by_member on assistant.connect_links (member_id, created_at desc);

-- ---- Messages handled, never their text (research R6) --------------------------------------------

create table assistant.messages (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- Telegram's numbers, which together name one message.
  chat_id bigint not null,
  message_id bigint not null,
  state text not null default 'working' check (state in ('working', 'saved', 'answered')),
  outcome text check (outcome in ('added', 'asked', 'nothing', 'failed', 'limit')),
  -- What the bot has to say besides what was added: fixed codes, never words.
  notes text[] not null default '{}' check (
    coalesce(array_length(notes, 1), 0) <= 20 and array_to_string(notes, ' ') ~ '^[a-z_ ]*$'),
  -- Counts towards the daily limits (AC-5.8).
  used_ai boolean not null default false,
  attempts smallint not null default 1 check (attempts between 1 and 2),
  claimed_at timestamptz not null default now(),
  -- The bot's answer, to change it after Undo.
  answer_message_id bigint,
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  unique (chat_id, message_id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint outcome_when_read check ((state = 'working') = (outcome is null))
);

-- Counting a day's messages.
create index messages_by_house on assistant.messages (house_id, created_at) where used_ai;
create index messages_by_member on assistant.messages (member_id, created_at desc);

-- ---- What a message added (AC-2.1, AC-4.1) ---------------------------------------------------------

create table assistant.message_results (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  message_id uuid not null,
  -- The order in the answer.
  position smallint not null check (position between 0 and 200),
  kind text not null check (
    kind in ('task', 'expense', 'item_added', 'item_quantity', 'item_unchanged')),
  -- A plain id: keys don't cross modules.
  record_id uuid not null,
  -- The record's last-changed time when it was saved: both are the
  -- transaction's own time (platform.stamp_audit_columns).
  saved_at timestamptz not null default now(),
  -- An item's quantity before the message, for Undo; null if it had none.
  previous_quantity text check (char_length(previous_quantity) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  unique (message_id, position),
  foreign key (house_id, message_id) references assistant.messages (house_id, id),
  constraint quantity_only_when_changed check (previous_quantity is null or kind = 'item_quantity')
);

-- ---- The question a person was asked (research R9) -------------------------------------------------

create table assistant.open_questions (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  message_id uuid not null,
  asks_for text not null check (
    asks_for in ('amount', 'confirm_amount', 'category', 'person', 'time', 'list')),
  -- What waits for the answer: the only place a message's words are kept.
  -- Emptied as soon as it's answered, dropped or too late.
  waiting jsonb check (jsonb_typeof(waiting) = 'array' and octet_length(waiting::text) <= 60000),
  -- The bot's question, to take its buttons away.
  question_message_id bigint,
  expires_at timestamptz not null default now() + interval '55 minutes',
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  foreign key (house_id, message_id) references assistant.messages (house_id, id),
  constraint emptied_when_closed check ((waiting is null) = (closed_at is not null)),
  constraint under_an_hour check (expires_at <= created_at + interval '55 minutes')
);

create unique index open_questions_one_per_member
  on assistant.open_questions (member_id) where closed_at is null;
create index open_questions_to_forget
  on assistant.open_questions (expires_at) where closed_at is null;

-- ---- The house rule, and who on top of it -------------------------------------------------------------

select platform.enable_household_table('assistant.house_settings');
select platform.enable_household_table('assistant.telegram_links');
select platform.enable_household_table('assistant.connect_links');
select platform.enable_household_table('assistant.messages');
select platform.enable_household_table('assistant.message_results');
select platform.enable_household_table('assistant.open_questions');

-- Restrictive: the house rule and this one must both allow it.
create policy admin_insert on assistant.house_settings
  as restrictive for insert to authenticated with check (identity.is_admin_of(house_id));
create policy admin_update on assistant.house_settings
  as restrictive for update to authenticated
  using (identity.is_admin_of(house_id)) with check (identity.is_admin_of(house_id));

do $$
declare
  t text;
begin
  foreach t in array array['telegram_links', 'connect_links', 'messages', 'open_questions'] loop
    execute format(
      'create policy own_member_select on assistant.%I as restrictive for select to authenticated using (member_id = platform.current_member_id())',
      t);
    execute format(
      'create policy own_member_insert on assistant.%I as restrictive for insert to authenticated with check (member_id = platform.current_member_id())',
      t);
    execute format(
      'create policy own_member_update on assistant.%I as restrictive for update to authenticated using (member_id = platform.current_member_id()) with check (member_id = platform.current_member_id())',
      t);
  end loop;
end;
$$;

-- A result belongs to whoever wrote its message.
create function assistant.is_own_message(message uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from assistant.messages m
    where m.id = is_own_message.message and m.member_id = platform.current_member_id());
$$;
revoke all on function assistant.is_own_message(uuid) from public;
grant execute on function assistant.is_own_message(uuid) to authenticated;

create policy own_member_select on assistant.message_results
  as restrictive for select to authenticated using (assistant.is_own_message(message_id));
create policy own_member_insert on assistant.message_results
  as restrictive for insert to authenticated with check (assistant.is_own_message(message_id));
create policy own_member_update on assistant.message_results
  as restrictive for update to authenticated
  using (assistant.is_own_message(message_id)) with check (assistant.is_own_message(message_id));

-- A Telegram account is linked only by pressing Start in it, and a link's end
-- has a reason: both through the functions below, never directly.
revoke insert, update on assistant.telegram_links from authenticated;

-- ---- The audit log ------------------------------------------------------------------------------------------

-- platform.write_audit_log's entry without the words waiting for an answer.
create function assistant.write_question_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_row jsonb := to_jsonb(new) - 'waiting';
  old_row jsonb;
  before_values jsonb;
  after_values jsonb;
  kind text;
begin
  if tg_op = 'INSERT' then
    kind := 'insert';
    after_values := new_row;
  else
    old_row := to_jsonb(old) - 'waiting';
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
  values (new.house_id, 'assistant.open_questions', new.id, kind, before_values, after_values,
          platform.current_member_id());
  return null;
end;
$$;
revoke all on function assistant.write_question_audit() from public;

drop trigger write_audit_log on assistant.open_questions;
create trigger write_audit_log
  after insert or update on assistant.open_questions
  for each row execute function assistant.write_question_audit();

-- Whose an audited row is, so the house's other adults can't read in the
-- history what they can't read in the tables (as google.is_own_row). Who turned
-- the assistant on or off is for the whole house.
create function assistant.is_own_row(table_name text, row_id uuid)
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
    when 'assistant.house_settings' then true
    when 'assistant.telegram_links' then
      exists (select 1 from assistant.telegram_links r where r.id = row_id and r.member_id = me)
    when 'assistant.connect_links' then
      exists (select 1 from assistant.connect_links r where r.id = row_id and r.member_id = me)
    when 'assistant.messages' then
      exists (select 1 from assistant.messages r where r.id = row_id and r.member_id = me)
    when 'assistant.message_results' then
      exists (select 1 from assistant.message_results r
              join assistant.messages m on m.id = r.message_id
              where r.id = row_id and m.member_id = me)
    when 'assistant.open_questions' then
      exists (select 1 from assistant.open_questions r where r.id = row_id and r.member_id = me)
    else false
  end;
end;
$$;
revoke all on function assistant.is_own_row(text, uuid) from public;
grant execute on function assistant.is_own_row(text, uuid) to authenticated;

create policy audit_log_assistant_own on platform.audit_log
  as restrictive
  for select to authenticated
  using (table_name not like 'assistant.%' or assistant.is_own_row(table_name, row_id));

-- ---- Who is writing (research R7) ------------------------------------------------------------------------------

-- The login behind a live link, or why there's none: `off` when the house
-- turned the assistant off, `unknown` for everyone else. Asked for every message
-- and button press, by the signed-out role, after Homi checked that the call is
-- Telegram's.
create function assistant.sender_of(telegram_user_id bigint)
returns table (state text, user_id uuid, email text, language text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
    select
      case when is_on then 'linked' else 'off' end,
      case when is_on then m.user_id end,
      case when is_on then u.email::text end,
      m.language
    from assistant.telegram_links l
    join identity.members m on m.id = l.member_id and m.house_id = l.house_id
    join identity.houses h on h.id = l.house_id
    join auth.users u on u.id = m.user_id
    cross join lateral (
      select exists (select 1 from assistant.house_settings s
                     where s.house_id = l.house_id and s.is_on and s.deleted_at is null) as is_on
    ) setting
    where l.telegram_user_id = sender_of.telegram_user_id
      and l.ended_at is null and l.deleted_at is null
      and m.removed_at is null and m.deleted_at is null and m.role <> 'kid'
      and h.deleted_at is null;
  if not found then
    return query select 'unknown', null::uuid, null::text, null::text;
  end if;
end;
$$;

-- ---- Linking (research R8; AC-1.4, AC-1.5, AC-1.7, AC-1.8) ------------------------------------------------------

-- Links the Telegram account that opened a connect link to the link's member.
-- `expired` for a code that's used, old, replaced or made up; `taken` for an
-- account that is another member's, and then nothing changes.
create function assistant.use_connect_link(code_hash text, telegram_user_id bigint, telegram_name text)
returns table (result text, user_id uuid, email text, language text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  link assistant.connect_links;
  person record;
begin
  select * into link from assistant.connect_links c
  where c.code_hash = use_connect_link.code_hash
    and c.used_at is null and c.deleted_at is null and c.expires_at > now()
  for update;

  select m.user_id, u.email::text as email, m.language into person
  from identity.members m
  join auth.users u on u.id = m.user_id
  join identity.houses h on h.id = m.house_id
  join assistant.house_settings s on s.house_id = m.house_id
  where m.id = link.member_id
    and m.removed_at is null and m.deleted_at is null and m.role <> 'kid'
    and h.deleted_at is null and s.is_on and s.deleted_at is null;
  if not found then
    return query select 'expired', null::uuid, null::text, null::text;
    return;
  end if;

  if exists (
    select 1 from assistant.telegram_links l
    where l.telegram_user_id = use_connect_link.telegram_user_id
      and l.ended_at is null and l.deleted_at is null and l.member_id <> link.member_id
  ) then
    return query select 'taken', null::uuid, null::text, person.language;
    return;
  end if;

  -- Stamped as the member's own doing, like a house's first rows (migration 0008).
  perform set_config('homi.acting_member_id', link.member_id::text, true);
  update assistant.connect_links c set used_at = now() where c.id = link.id;
  update assistant.telegram_links l set ended_at = now(), ended_reason = 'replaced'
  where l.member_id = link.member_id and l.ended_at is null;
  insert into assistant.telegram_links (house_id, member_id, telegram_user_id, telegram_name)
  values (link.house_id, link.member_id, use_connect_link.telegram_user_id,
          use_connect_link.telegram_name);
  perform set_config('homi.acting_member_id', '', true);

  return query select 'linked', person.user_id, person.email, person.language;
exception
  -- The same account opened two members' links at the same moment.
  when unique_violation then
    return query select 'taken', null::uuid, null::text, person.language;
end;
$$;

revoke all on function assistant.sender_of(bigint) from public;
revoke all on function assistant.use_connect_link(text, bigint, text) from public;
grant execute on function assistant.sender_of(bigint) to anon;
grant execute on function assistant.use_connect_link(text, bigint, text) to anon;

-- ---- Ending links (AC-1.6, AC-5.5) ---------------------------------------------------------------------------------

-- Ends these members' links and empties what waited for their answer. For the
-- three functions below only.
create function assistant.end_links(members uuid[], reason text)
returns void
language sql
set search_path = ''
as $$
  update assistant.telegram_links l set ended_at = now(), ended_reason = end_links.reason
  where l.member_id = any(end_links.members) and l.ended_at is null;
  update assistant.connect_links c set expires_at = now()
  where c.member_id = any(end_links.members) and c.used_at is null and c.expires_at > now();
  update assistant.open_questions q set waiting = null, closed_at = now()
  where q.member_id = any(end_links.members) and q.closed_at is null;
$$;
revoke all on function assistant.end_links(uuid[], text) from public, anon, authenticated, service_role;

create function assistant.disconnect()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := platform.current_member_id();
begin
  if me is null then
    raise exception 'Only a member' using errcode = 'insufficient_privilege';
  end if;
  perform assistant.end_links(array[me], 'disconnected');
end;
$$;

-- Called in the same transaction as the leave or the removal, before it: by
-- the person themself, or by an admin of their house.
create function assistant.release_member(member uuid)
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
  perform assistant.end_links(
    array[release_member.member],
    case when release_member.member = me then 'left' else 'removed' end);
end;
$$;

-- Called in the same transaction as the house's deletion, before it. A house
-- that's restored later starts without links.
create function assistant.release_house()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  house uuid;
begin
  select m.house_id into house from identity.members m
  where m.id = platform.current_member_id();
  if house is null or not identity.is_admin_of(house) then
    raise exception 'Only an admin of the house' using errcode = 'insufficient_privilege';
  end if;
  perform assistant.end_links(
    array(select m.id from identity.members m where m.house_id = house), 'house_deleted');
end;
$$;

revoke all on function assistant.disconnect() from public;
revoke all on function assistant.release_member(uuid) from public;
revoke all on function assistant.release_house() from public;
grant execute on function assistant.disconnect() to authenticated;
grant execute on function assistant.release_member(uuid) to authenticated;
grant execute on function assistant.release_house() to authenticated;

-- ---- The daily limits (research R12; AC-5.8) --------------------------------------------------------------------------

-- Lets one of the caller's own messages go to the AI, and counts it, or says
-- no: the person's or the house's messages since `day_start` are used up. One at
-- a time per house, so two messages at once can't both be the last one. A
-- function, because a person can't see the others' messages to count them.
create function assistant.count_reading(
  message uuid, day_start timestamptz, per_person integer, per_house integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := platform.current_member_id();
  mine assistant.messages;
begin
  select * into mine from assistant.messages m
  where m.id = count_reading.message and m.member_id = me;
  if not found then
    raise exception 'Not the caller''s own message' using errcode = 'insufficient_privilege';
  end if;
  if mine.used_ai then
    return true;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant.limit:' || mine.house_id::text, 0));
  if (select count(*) >= count_reading.per_house
           or count(*) filter (where m.member_id = me) >= count_reading.per_person
      from assistant.messages m
      where m.house_id = mine.house_id and m.used_ai and m.created_at >= count_reading.day_start) then
    return false;
  end if;
  update assistant.messages m set used_ai = true where m.id = mine.id;
  return true;
end;
$$;
revoke all on function assistant.count_reading(uuid, timestamptz, integer, integer) from public;
grant execute on function assistant.count_reading(uuid, timestamptz, integer, integer) to authenticated;

-- ---- Forgetting questions nobody answered (AC-3.5, AC-5.7) ---------------------------------------------------------------

create function assistant.forget_expired()
returns void
language sql
set search_path = ''
as $$
  update assistant.open_questions q set waiting = null, closed_at = now()
  where q.closed_at is null and q.expires_at <= now();
$$;
revoke all on function assistant.forget_expired() from public, anon, authenticated, service_role;

-- Inside the database: it never calls the app, so it costs Vercel nothing. The one
-- schedule that doesn't go through platform.call_job_when_due (decision #122).
select cron.schedule('assistant-forget', '*/5 * * * *', $$select assistant.forget_expired()$$);

-- ---- Erasing a person (AC-5.9) ------------------------------------------------------------------------------------------

-- For the account-erasure path only, as google.erase_member (migration 0043).
create function assistant.erase_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone_rows uuid[] := '{}';
  ids uuid[];
begin
  if not notifications.called_by_job() then
    raise exception 'Only the account-erasure path erases a person'
      using errcode = 'insufficient_privilege';
  end if;

  perform set_config('platform.erasing', 'on', true);

  -- Deleted ones included; each before what it points at.
  with gone as (delete from assistant.open_questions q
                where q.member_id = erase_member.member returning q.id)
  select coalesce(array_agg(id), '{}') into ids from gone;
  gone_rows := gone_rows || ids;

  with gone as (delete from assistant.message_results r using assistant.messages m
                where m.id = r.message_id and m.member_id = erase_member.member returning r.id)
  select coalesce(array_agg(id), '{}') into ids from gone;
  gone_rows := gone_rows || ids;

  with gone as (delete from assistant.messages m
                where m.member_id = erase_member.member returning m.id)
  select coalesce(array_agg(id), '{}') into ids from gone;
  gone_rows := gone_rows || ids;

  with gone as (delete from assistant.connect_links c
                where c.member_id = erase_member.member returning c.id)
  select coalesce(array_agg(id), '{}') into ids from gone;
  gone_rows := gone_rows || ids;

  with gone as (delete from assistant.telegram_links l
                where l.member_id = erase_member.member returning l.id)
  select coalesce(array_agg(id), '{}') into ids from gone;
  gone_rows := gone_rows || ids;

  delete from platform.audit_log a
  where a.table_name like 'assistant.%' and a.row_id = any(gone_rows);

  perform set_config('platform.erasing', '', true);
end;
$$;
revoke all on function assistant.erase_member(uuid) from public;
grant execute on function assistant.erase_member(uuid) to service_role;

-- ---- Release switch ---------------------------------------------------------------------------------------------------------

insert into platform.release_switches (feature) values ('assistant') on conflict do nothing;
