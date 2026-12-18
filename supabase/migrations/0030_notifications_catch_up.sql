-- Spec 008: brings the shared test project (homi-test) up to the final 0021.
--
-- 0021 changed three times inside pull request #131 after homi-test had
-- first applied it (at its T002 commit). A migration runs only once, so
-- homi-test never got the four functions T003 added below, nor the tighter
-- link check from that pull request's review: turning notifications on
-- failed there ("function notifications.delivery_settings(uuid[]) does not
-- exist"). Production applied 0021 once, at the merge, in its final form,
-- and so did every local database: for them this changes nothing, because
-- the text below is 0021's own (decision #87).
--
-- No later migration redefines these functions, so re-creating them undoes
-- nothing.

-- ---- The link check (0021, notifications.queue.link) -----------------------------------

alter table notifications.queue drop constraint if exists queue_link_check;
alter table notifications.queue add constraint queue_link_check check (
  char_length(link) <= 500 and link ~ '^/($|[^/\\[:space:][:cntrl:]])[^[:space:][:cntrl:]]*$');

-- ---- Writing for someone else (0021, T003) ---------------------------------------------

-- Whether the caller is a scheduled job (the service role), not a person.
create or replace function notifications.called_by_job()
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
create or replace function notifications.add_notification(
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
create or replace function notifications.delivery_settings(members uuid[])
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
create or replace function notifications.withdraw_notifications(about_type text, about_id text, of_types text[])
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
