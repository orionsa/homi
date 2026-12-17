-- Spec 008, T001: the notifications schema (specs/008-notifications-today/data-model.md;
-- research R1, R4, R8, R10, R11).
--
-- Five household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete):
-- a person's devices, their notifications (the outgoing queue and the in-app
-- list in one), one row per notification per device, the types they turned
-- off, and their quiet periods. Every reference to a member or to another
-- row here is a composite key on (house_id, id), so a row can never point
-- into another house (decision #61).
--
-- On top of the house rule, every table has a restrictive own-member rule:
-- only the person a row belongs to reads or changes it, even inside their
-- house (R10). Jobs use the service role, which row-level security doesn't
-- apply to. The schema isn't exposed through Supabase's REST API (decision
-- #34; supabase/config.toml).
--
-- Also here: the audit log's rule that hides these tables' history from
-- everyone but the person, the `notifications` setup step, and the
-- `notifications` release switch, off. Nothing is visible in the app yet.

create schema notifications;
grant usage on schema notifications to authenticated, service_role;

-- ---- Rules shared by the tables ------------------------------------------------------

-- Every notification type (research R6). `test` and `summary` have no
-- setting; the rest are one each in personal settings. The same list as
-- src/modules/notifications/rules/catalog.ts.
create function notifications.is_type(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value in ('task_asked', 'task_answered', 'task_reminder', 'task_unassigned_soon',
                   'task_comment', 'event_reminder', 'going_shopping', 'bill_waiting',
                   'test', 'summary');
$$;

-- A push endpoint on one of the known push services (R10), so Homi's server
-- never posts to an address someone made up: Google (Chrome, Edge on
-- Android), Apple (Safari, iPhone), Mozilla (Firefox) and Microsoft (Edge on
-- Windows). https, the host right after the scheme (no user name, no port),
-- then a path. The same rule as src/modules/notifications/schemas.ts.
create function notifications.is_push_endpoint(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(value) <= 2000
    and value ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^\s]+$';
$$;

-- A browser's key, base64url (letters, digits, - and _), as the browser
-- gives it.
create function notifications.is_key(value text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(value) between 1 and max_length and value ~ '^[A-Za-z0-9_-]+={0,2}$';
$$;

-- ---- Devices (AC-1.3, AC-1.7) ----------------------------------------------------------

create table notifications.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  endpoint text not null check (notifications.is_push_endpoint(endpoint)),
  p256dh text not null check (notifications.is_key(p256dh, 200)),
  auth text not null check (notifications.is_key(auth, 100)),
  -- "iPhone", "Android", "Chrome on Windows"…: trimmed, up to 60 characters.
  label text not null check (char_length(label) between 1 and 60 and label = btrim(label)),
  -- The last successful send.
  last_used_at timestamptz,
  -- When the push service said the device is gone; the row is soft-deleted then.
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id)
);

-- One live row per device; registering it again restores the old row.
create unique index push_subscriptions_endpoint_once
  on notifications.push_subscriptions (endpoint) where deleted_at is null;
create index push_subscriptions_by_member
  on notifications.push_subscriptions (member_id) where deleted_at is null;

-- ---- Notifications: the queue and the list (decision #7; R4, R5, R6, R11) --------------

create table notifications.queue (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- The recipient.
  member_id uuid not null,
  type text not null check (notifications.is_type(type)),
  -- Who caused it; never the recipient (FR-005).
  actor_member_id uuid,
  -- What it's about: a task, event, series, shopping trip or bill period (a
  -- bill period's id is "<bill id>:<month>").
  subject_type text check (subject_type in ('task', 'event', 'series', 'trip', 'bill_period')),
  subject_id text check (char_length(subject_id) between 1 and 100),
  -- The values its text needs (R6): never finished text.
  params jsonb not null default '{}' check (jsonb_typeof(params) = 'object'),
  -- A path inside Homi: "/" and then not a second "/" or "\" (no other site).
  -- A path inside Homi: no other site ("//…"), and no spaces or control
  -- characters, which browsers drop from a link before reading it ("/<tab>/…").
  link text not null check (
    char_length(link) <= 500 and link ~ '^/($|[^/\\[:space:][:cntrl:]])[^[:space:][:cntrl:]]*$'),
  actions text[] not null default '{}'
    check (actions <@ array['accept', 'decline', 'take', 'done', 'paid', 'open_list', 'enter_amount']
           and cardinality(actions) <= 3),
  -- Once means once (R11): unique per recipient where set.
  dedupe_key text check (char_length(dedupe_key) between 1 and 200),
  -- When the phone notification may go; null = list only (the type is off).
  deliver_after timestamptz,
  -- The sender's two-minute claim (R4).
  claimed_until timestamptz,
  -- Every device has a result, or it went in a summary.
  sent_at timestamptz,
  -- No longer applies, before it was sent (R5).
  withdrawn_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  foreign key (house_id, actor_member_id) references identity.members (house_id, id),
  constraint actor_is_not_recipient check (actor_member_id is distinct from member_id),
  constraint subject_together check ((subject_type is null) = (subject_id is null))
);

create unique index queue_dedupe_once
  on notifications.queue (member_id, dedupe_key) where dedupe_key is not null;
-- The list, newest first.
create index queue_list on notifications.queue (member_id, created_at desc);
-- The bell.
create index queue_unread on notifications.queue (member_id) where read_at is null;
-- The sender.
create index queue_due on notifications.queue (deliver_after)
  where sent_at is null and withdrawn_at is null;
-- Withdraw.
create index queue_by_subject on notifications.queue (subject_type, subject_id)
  where sent_at is null;

-- ---- One notification on one device (R4, FR-016) ----------------------------------------

create table notifications.deliveries (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- The recipient, for the own-member rule.
  member_id uuid not null,
  queue_id uuid not null,
  subscription_id uuid not null,
  sent_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  -- 1, 5, 15, 60 minutes after a failure.
  next_attempt_at timestamptz,
  -- The status code and a short reason, never the payload.
  last_error text check (char_length(last_error) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  unique (queue_id, subscription_id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  foreign key (house_id, queue_id) references notifications.queue (house_id, id),
  foreign key (house_id, subscription_id) references notifications.push_subscriptions (house_id, id)
);

-- ---- Types a person turned off (AC-5.1, AC-5.2) -----------------------------------------

create table notifications.preferences (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- A catalog type with a setting: not `test` or `summary`.
  type text not null check (notifications.is_type(type) and type not in ('test', 'summary')),
  enabled boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id)
);

create unique index preferences_type_once
  on notifications.preferences (member_id, type) where deleted_at is null;

-- ---- Quiet periods (AC-5.3, R8) -------------------------------------------------------------

create table notifications.quiet_hours (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  member_id uuid not null,
  -- 0 (Sunday) to 6; both null = every day, and then the times may cross midnight.
  start_day smallint check (start_day between 0 and 6),
  end_day smallint check (end_day between 0 and 6),
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint days_together check ((start_day is null) = (end_day is null)),
  -- A period has a length: different times every day, or a different day
  -- and time from start to end.
  constraint has_a_length check (
    (start_day is null and start_time <> end_time)
    or (start_day is not null and (start_day <> end_day or start_time <> end_time)))
);

create index quiet_hours_by_member
  on notifications.quiet_hours (member_id) where deleted_at is null;

-- At most 10 periods per person, counting rows not deleted (adding one, or
-- restoring one). Concurrent adds for one person wait for each other.
create function notifications.limit_quiet_hours()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is null and (tg_op = 'INSERT' or old.deleted_at is not null) then
    perform pg_advisory_xact_lock(hashtext('notifications.quiet_hours:' || new.member_id::text));
    if (select count(*) from notifications.quiet_hours q
        where q.member_id = new.member_id and q.deleted_at is null and q.id <> new.id) >= 10 then
      raise exception 'A person has at most 10 quiet periods'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function notifications.limit_quiet_hours() from public;

create trigger limit_quiet_hours
  before insert or update on notifications.quiet_hours
  for each row execute function notifications.limit_quiet_hours();

-- ---- The house rule, and only the person (R10) ----------------------------------------------

select platform.enable_household_table('notifications.push_subscriptions');
select platform.enable_household_table('notifications.queue');
select platform.enable_household_table('notifications.deliveries');
select platform.enable_household_table('notifications.preferences');
select platform.enable_household_table('notifications.quiet_hours');

-- Restrictive: the house rule and this one must both allow it (AC-7.1).
do $$
declare
  t text;
begin
  foreach t in array array['push_subscriptions', 'queue', 'deliveries', 'preferences', 'quiet_hours'] loop
    execute format(
      'create policy own_member_select on notifications.%I as restrictive for select to authenticated using (member_id = platform.current_member_id())',
      t);
    execute format(
      'create policy own_member_insert on notifications.%I as restrictive for insert to authenticated with check (member_id = platform.current_member_id())',
      t);
    execute format(
      'create policy own_member_update on notifications.%I as restrictive for update to authenticated using (member_id = platform.current_member_id()) with check (member_id = platform.current_member_id())',
      t);
  end loop;
end;
$$;

-- ---- The audit log: notifications history only for its person (AC-7.3, R10) -----------------

-- Whether an audited notifications row belongs to the signed-in member. An
-- update's entry holds only the columns that changed, so the row itself is
-- looked up (member_id never changes). Rows erased for good have no owner left.
create function notifications.is_own_row(table_name text, row_id uuid)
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
    when 'notifications.push_subscriptions' then
      exists (select 1 from notifications.push_subscriptions r where r.id = row_id and r.member_id = me)
    when 'notifications.queue' then
      exists (select 1 from notifications.queue r where r.id = row_id and r.member_id = me)
    when 'notifications.deliveries' then
      exists (select 1 from notifications.deliveries r where r.id = row_id and r.member_id = me)
    when 'notifications.preferences' then
      exists (select 1 from notifications.preferences r where r.id = row_id and r.member_id = me)
    when 'notifications.quiet_hours' then
      exists (select 1 from notifications.quiet_hours r where r.id = row_id and r.member_id = me)
    else false
  end;
end;
$$;

revoke all on function notifications.is_own_row(text, uuid) from public;
grant execute on function notifications.is_own_row(text, uuid) to authenticated;

-- Members still read their house's history; personal notification rows only
-- their own.
create policy audit_log_notifications_own on platform.audit_log
  as restrictive
  for select to authenticated
  using (table_name not like 'notifications.%' or notifications.is_own_row(table_name, row_id));

-- ---- Writing for someone else (T003; contracts/notifications-module.md) -------------------

-- A person's action notifies other people: assigning a task notifies the
-- assignee, going shopping the other adults. The own-member rules above stop
-- one member from writing, reading or changing another's rows, so these
-- three functions do exactly those steps, with their own checks, in the
-- caller's transaction (the notification exists only if the change saved).
-- A job (the service role) may use them for any house; a person only for
-- their own house, as themself. Nothing else of another person's is reachable.

-- Whether the caller is a scheduled job (the service role), not a person.
create function notifications.called_by_job()
returns boolean
language sql
stable
set search_path = ''
as $$
  -- Both the database role and the claims: a claim alone can be set by any session.
  select current_setting('role', true) = 'service_role'
    and coalesce(auth.jwt() ->> 'role', '') = 'service_role';
$$;

revoke all on function notifications.called_by_job() from public;

-- Adds one notification for one person (`enqueue`). Only an active adult
-- with a login in a house that isn't deleted is ever notified (AC-3.11):
-- for anyone else nothing is added and the answer is false. A once-only key
-- the person already has adds nothing either (R11). A person may notify only
-- the members of their own house, and only as themself.
create function notifications.add_notification(
  recipient uuid,
  notification_type text,
  actor uuid,
  about_type text,
  about_id text,
  values_for_text jsonb,
  path text,
  buttons text[],
  once_key text,
  push_after timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  house uuid;
  caller uuid := platform.current_member_id();
  added uuid;
begin
  select m.house_id into house
  from identity.members m
  join identity.houses h on h.id = m.house_id
  where m.id = recipient
    and m.role in ('admin', 'adult')
    and m.user_id is not null
    and m.removed_at is null
    and m.deleted_at is null
    and h.deleted_at is null;
  if house is null then
    return false;
  end if;

  if not notifications.called_by_job() then
    if caller is null or not platform.is_member_of(house) then
      raise exception 'Only a member of the house can notify its members'
        using errcode = 'insufficient_privilege';
    end if;
    if actor is not null and actor <> caller then
      raise exception 'A person notifies others only as themself'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  insert into notifications.queue
    (house_id, member_id, type, actor_member_id, subject_type, subject_id, params, link,
     actions, dedupe_key, deliver_after)
  values
    (house, recipient, notification_type, actor, about_type, about_id,
     coalesce(values_for_text, '{}'), path, coalesce(buttons, '{}'), once_key, push_after)
  on conflict (member_id, dedupe_key) where dedupe_key is not null do nothing
  returning id into added;
  return added is not null;
end;
$$;

revoke all on function notifications.add_notification(uuid, text, uuid, text, text, jsonb, text, text[], text, timestamptz) from public;
grant execute on function notifications.add_notification(uuid, text, uuid, text, text, jsonb, text, text[], text, timestamptz)
  to authenticated, service_role;

-- What `enqueue` needs to decide when a person's phone notification may go:
-- the types they turned off and their quiet periods (AC-5.2, AC-5.4). For a
-- person, only about members of their own house; the app uses it to set
-- `deliver_after` and shows none of it.
create function notifications.delivery_settings(members uuid[])
returns table (member_id uuid, types_off text[], periods jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  is_job boolean := notifications.called_by_job();
begin
  return query
  select
    m.id,
    coalesce((select array_agg(p.type order by p.type) from notifications.preferences p
              where p.member_id = m.id and p.deleted_at is null and not p.enabled), '{}'),
    coalesce((select jsonb_agg(jsonb_build_object(
                'startDay', q.start_day, 'startTime', q.start_time,
                'endDay', q.end_day, 'endTime', q.end_time) order by q.created_at)
              from notifications.quiet_hours q
              where q.member_id = m.id and q.deleted_at is null), '[]')
  from identity.members m
  where m.id = any(members)
    and (is_job or platform.is_member_of(m.house_id));
end;
$$;

revoke all on function notifications.delivery_settings(uuid[]) from public;
grant execute on function notifications.delivery_settings(uuid[]) to authenticated, service_role;

-- Marks unsent notifications of these types about one subject as withdrawn
-- (`withdraw`; R5, AC-5.6): never pushed, still in the list. A person can
-- withdraw only in their own house. Answers how many were withdrawn.
create function notifications.withdraw_notifications(about_type text, about_id text, of_types text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_job boolean := notifications.called_by_job();
  changed integer;
begin
  update notifications.queue q
  set withdrawn_at = now()
  where q.subject_type = about_type
    and q.subject_id = about_id
    and q.type = any(of_types)
    and q.sent_at is null
    and q.withdrawn_at is null
    and q.deleted_at is null
    and (is_job or platform.is_member_of(q.house_id));
  get diagnostics changed = row_count;
  return changed;
end;
$$;

revoke all on function notifications.withdraw_notifications(text, text, text[]) from public;
grant execute on function notifications.withdraw_notifications(text, text, text[]) to authenticated, service_role;

-- ---- Setup step "Install and notifications" (research R12) ----------------------------------

-- A personal step, like "you". The app offers it from T006 on.
alter table identity.setup_steps drop constraint setup_steps_step_check;
alter table identity.setup_steps
  add constraint setup_steps_step_check
  check (step in ('you', 'members', 'money', 'shopping', 'notifications'));

alter table identity.setup_steps drop constraint personal_steps_have_a_member;
alter table identity.setup_steps
  add constraint personal_steps_have_a_member
  check ((step in ('you', 'notifications')) = (member_id is not null));

drop policy setup_steps_own_or_admin on identity.setup_steps;
create policy setup_steps_own_or_admin on identity.setup_steps
  as restrictive
  for insert to authenticated
  with check (
    (step in ('you', 'notifications') and member_id = platform.current_member_id())
    or (step in ('members', 'money', 'shopping') and identity.is_admin_of(house_id))
  );

-- ---- Release switch -------------------------------------------------------------------------

insert into platform.release_switches (feature) values ('notifications') on conflict do nothing;
