-- Spec 005, T003: live updates for shopping lists (research R2; data-model.md,
-- "Live updates").
--
-- After a trip or an item changes, the database sends a tiny message on the
-- house's private Realtime channel, `shopping:<house id>`: only which list and
-- trip changed, never what. Phones that receive it reload the list from the
-- server, which reads it under row-level security as always. Realtime sends
-- the message only once the change commits, so a change that's rolled back is
-- never announced.
--
-- Only signed-in members of the house may receive it (the policy below, the
-- same check as every household table), and nobody may send on these channels
-- from a phone (no insert policy). Realtime's "Allow public access" is off on
-- both Supabase projects, so only private channels exist (setup guide).

-- ---- The announcement ------------------------------------------------------------

-- Security definer, owned by the migration's role: members need no rights on
-- Realtime's tables to cause an announcement.
create function shopping.announce_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  list uuid;
  trip uuid;
begin
  if tg_table_name = 'trips' then
    list := new.list_id;
    trip := new.id;
  else
    trip := new.trip_id;
    select t.list_id into list from shopping.trips t where t.id = new.trip_id;
  end if;
  perform realtime.send(
    jsonb_build_object('list_id', list, 'trip_id', trip),
    'changed',
    'shopping:' || new.house_id::text,
    true
  );
  return null;
end;
$$;

revoke all on function shopping.announce_change() from public;

create trigger announce_change
  after insert or update on shopping.trips
  for each row execute function shopping.announce_change();

create trigger announce_change
  after insert or update on shopping.trip_items
  for each row execute function shopping.announce_change();

-- ---- Who may receive it -----------------------------------------------------------

-- The topic must be exactly `shopping:` and a house id; anything else (another
-- prefix, a malformed id) is refused rather than failing on the cast.
create function shopping.may_receive(topic text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if topic !~ '^shopping:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return platform.is_member_of(substr(topic, 10)::uuid);
end;
$$;

revoke all on function shopping.may_receive(text) from public;
grant execute on function shopping.may_receive(text) to authenticated;

create policy shopping_members_receive on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and shopping.may_receive(realtime.topic()));
