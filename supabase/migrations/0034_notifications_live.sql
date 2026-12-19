-- The bell and the notifications list update live (the product owner,
-- 2026-12-19; decision #92): with Homi open in two browsers, a notification
-- for one person shows in their bell and list without reloading, and reading
-- it in one browser clears it in the other.
--
-- As for shopping lists (migration 0016): after a person's notification is
-- added, read or removed, the database sends a tiny message on that person's
-- private Realtime channel, `notifications:<member id>`, holding only the
-- notification's id, never its text. The screen then reloads from the
-- server, which reads under row-level security as always. Realtime sends it
-- only once the change commits.
--
-- Only the member themself may receive it (the policy below), and nobody may
-- send on these channels from a browser (no insert policy).

-- ---- The announcement ------------------------------------------------------------

-- Security definer, owned by the migration's role: the jobs and people whose
-- changes cause it need no rights on Realtime's tables.
create function notifications.announce_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('id', new.id),
    'changed',
    'notifications:' || new.member_id::text,
    true
  );
  return null;
end;
$$;

revoke all on function notifications.announce_change() from public;

-- A new notification, one read (or all read), or one withdrawn or removed.
-- Not the sender's own bookkeeping (claims, sent_at), which the list doesn't show.
create trigger announce_change
  after insert or update of read_at, withdrawn_at, deleted_at on notifications.queue
  for each row execute function notifications.announce_change();

-- ---- Who may receive it -----------------------------------------------------------

-- The topic must be exactly `notifications:` and the signed-in person's own
-- active member id; anything else is refused rather than failing on a cast.
create function notifications.may_receive(topic text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if topic !~ '^notifications:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return substr(topic, 15)::uuid = platform.current_member_id();
end;
$$;

revoke all on function notifications.may_receive(text) from public;
grant execute on function notifications.may_receive(text) to authenticated;

create policy notifications_member_receives on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and notifications.may_receive(realtime.topic()));
