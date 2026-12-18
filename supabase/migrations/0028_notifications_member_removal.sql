-- Spec 008, T016: a member removed or leaving, and erasing a person
-- (AC-6.1, AC-6.2; research R10).
--
-- A person's notification rows are theirs alone (the own-member rules), so
-- an admin removing someone can't change them directly. These two functions
-- do exactly what removal and erasure need, with their own checks.

-- Removed or leaving (AC-6.1): their notifications not yet sent are
-- withdrawn (they stay in the list, which the person can no longer open),
-- and their devices are turned off. Called in the same transaction as the
-- removal, by an admin of their house, or by the person themself leaving.
create function notifications.release_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  house uuid;
begin
  select m.house_id into house from identity.members m where m.id = member;
  if house is null then
    raise exception 'No such member' using errcode = 'insufficient_privilege';
  end if;
  if not (notifications.called_by_job()
          or member = platform.current_member_id()
          or identity.is_admin_of(house)) then
    raise exception 'Only an admin of the house, or the member themself'
      using errcode = 'insufficient_privilege';
  end if;
  update notifications.queue q
  set withdrawn_at = now()
  where q.member_id = member and q.sent_at is null and q.withdrawn_at is null
    and q.deleted_at is null;
  update notifications.push_subscriptions s
  set deleted_at = now()
  where s.member_id = member and s.deleted_at is null;
end;
$$;

revoke all on function notifications.release_member(uuid) from public;
grant execute on function notifications.release_member(uuid) to authenticated, service_role;

-- Rows are never deleted (soft delete), with one exception: erasing a
-- person's account (constitution, "Data"). The block lets a delete through
-- only while `platform.erasing` is set for the transaction, which only
-- erasing functions do; the delete privilege itself stays revoked from
-- every app role, so nothing else can delete even with the setting.
create or replace function platform.block_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('platform.erasing', true), '') = 'on' then
    return old;
  end if;
  raise exception 'Rows in %.% are never deleted. Set deleted_at instead (soft delete).',
    tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

-- Erasing a person (AC-6.2), for the account-erasure path only (the
-- service role): their devices, their list, its deliveries, their types and
-- quiet hours go for good. In others' "commented on" notifications, the
-- start of their comment is cleared; those rows then name a deleted member
-- once the person's member row is erased. Their audit entries stay, readable
-- by nobody (their rows no longer exist to own them).
create function notifications.erase_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not notifications.called_by_job() then
    raise exception 'Only the account-erasure path erases a person'
      using errcode = 'insufficient_privilege';
  end if;
  perform set_config('platform.erasing', 'on', true);
  delete from notifications.deliveries d
  where d.member_id = member
     or d.queue_id in (select q.id from notifications.queue q where q.member_id = member);
  delete from notifications.queue q where q.member_id = member;
  delete from notifications.push_subscriptions s where s.member_id = member;
  delete from notifications.preferences p where p.member_id = member;
  delete from notifications.quiet_hours h where h.member_id = member;
  perform set_config('platform.erasing', '', true);
  update notifications.queue q
  set params = jsonb_set(q.params, '{comment}', '""'::jsonb)
  where q.type = 'task_comment' and q.actor_member_id = member and q.params ? 'comment';
end;
$$;

revoke all on function notifications.erase_member(uuid) from public;
grant execute on function notifications.erase_member(uuid) to service_role;
