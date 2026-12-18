-- Spec 008, T016 after the independent review: erasing a person removes
-- their notification data from the audit log too (AC-6.2), and only the
-- database owner's own functions can use the erasing window.
--
-- 1. The `platform.erasing` setting is a custom setting any session can set,
--    so on its own it would let nothing through: the app's roles have no
--    delete privilege anyway. The blocks now also require that the statement
--    runs as the database owner (a security-definer function), never as
--    anon, authenticated or service_role.
-- 2. The audit log, append-only for everything else, lets an erasing
--    function remove or redact a person's entries. Truncate stays blocked.
-- 3. `notifications.erase_member` removes the audit entries of the rows it
--    deletes, and clears the comment start in the audit entries of others'
--    "commented on" notifications (their insert, and the clearing itself).

create or replace function platform.is_erasing()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('platform.erasing', true), '') = 'on'
    and current_user not in ('anon', 'authenticated', 'service_role');
$$;

revoke all on function platform.is_erasing() from public;

create or replace function platform.block_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and platform.is_erasing() then
    return old;
  end if;
  raise exception 'Rows in %.% are never deleted. Set deleted_at instead (soft delete).',
    tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

create or replace function platform.block_audit_log_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and platform.is_erasing() then
    return old;
  end if;
  if tg_op = 'UPDATE' and platform.is_erasing() then
    return new;
  end if;
  raise exception 'platform.audit_log is append-only: entries can''t be changed or removed'
    using errcode = 'insufficient_privilege';
end;
$$;

create or replace function notifications.erase_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone uuid[];
  quoted uuid[];
begin
  if not notifications.called_by_job() then
    raise exception 'Only the account-erasure path erases a person'
      using errcode = 'insufficient_privilege';
  end if;
  perform set_config('platform.erasing', 'on', true);

  -- Every row of theirs that goes, for their audit entries.
  select coalesce(array_agg(id), '{}') into gone from (
    select d.id from notifications.deliveries d
    where d.member_id = member
       or d.queue_id in (select q.id from notifications.queue q where q.member_id = member)
    union all select q.id from notifications.queue q where q.member_id = member
    union all select s.id from notifications.push_subscriptions s where s.member_id = member
    union all select p.id from notifications.preferences p where p.member_id = member
    union all select h.id from notifications.quiet_hours h where h.member_id = member
  ) rows;

  delete from notifications.deliveries d
  where d.member_id = member
     or d.queue_id in (select q.id from notifications.queue q where q.member_id = member);
  delete from notifications.queue q where q.member_id = member;
  delete from notifications.push_subscriptions s where s.member_id = member;
  delete from notifications.preferences p where p.member_id = member;
  delete from notifications.quiet_hours h where h.member_id = member;
  delete from platform.audit_log a
  where a.table_name like 'notifications.%' and a.row_id = any(gone);

  -- Others' "commented on" notifications: the start of their comment goes,
  -- in the rows and in every audit entry of those rows.
  select coalesce(array_agg(q.id), '{}') into quoted from notifications.queue q
  where q.type = 'task_comment' and q.actor_member_id = member;
  update notifications.queue q
  set params = jsonb_set(q.params, '{comment}', '""'::jsonb)
  where q.id = any(quoted) and q.params ? 'comment';
  update platform.audit_log a
  set before = jsonb_set(a.before, '{params,comment}', '""'::jsonb, false),
      after = jsonb_set(a.after, '{params,comment}', '""'::jsonb, false)
  where a.table_name = 'notifications.queue' and a.row_id = any(quoted);

  perform set_config('platform.erasing', '', true);
end;
$$;

revoke all on function notifications.erase_member(uuid) from public;
grant execute on function notifications.erase_member(uuid) to service_role;
