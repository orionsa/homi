-- Spec 002, T005: deleting and restoring a house (data-model.md; research R7).
--
-- Deleting is a soft delete by an admin (check_house_change, 0007). Its
-- members are then marked removed with the house, with the same time, so the
-- house disappears for everyone and its people can create or join another
-- house. Restoring brings back the house and, of the members removed with
-- it, every kid and everyone who has no other house; the others stay
-- "former member".

-- ---- Members leave with their house ------------------------------------------

-- The deleting admin is removed too, part-way through the update; the acting
-- member setting (research R8) keeps them recorded as the remover of every
-- member, and as the actor in the audit log. It stays set until the
-- transaction ends (the admin's own request), because the house's own audit
-- entry is written after this trigger.
create function identity.remove_members_with_house()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('homi.acting_member_id', coalesce(platform.current_member_id()::text, ''), true);
  update identity.members
  set removed_at = new.deleted_at, removed_reason = 'house_deleted'
  where house_id = new.id and removed_at is null and deleted_at is null;
  return null;
end;
$$;

create trigger remove_members_with_house
  after update of deleted_at on identity.houses
  for each row
  when (old.deleted_at is null and new.deleted_at is not null)
  execute function identity.remove_members_with_house();

-- ---- Restoring (shared by both ways in) ---------------------------------------

-- Not granted to anyone: called by the two functions below.
create function identity.restore_house_now(house uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted timestamptz;
begin
  select h.deleted_at into deleted from identity.houses h where h.id = house for update;
  if deleted is null then
    return; -- already restored (two admins restoring at once)
  end if;

  update identity.houses set deleted_at = null where id = house;

  update identity.members m
  set removed_at = null
  where m.house_id = house
    and m.removed_reason = 'house_deleted'
    and m.removed_at = deleted
    and m.deleted_at is null
    and (
      m.user_id is null
      or not exists (
        select 1 from identity.members o
        where o.user_id = m.user_id and o.id <> m.id
          and o.removed_at is null and o.deleted_at is null
      )
    );
end;
$$;

revoke all on function identity.restore_house_now(uuid) from public;

-- ---- Restoring in the app: former admins, within 30 days -------------------------

-- Houses the signed-in person may restore: deleted under 30 days ago, they were
-- an admin removed with it, and they have no house now.
create function identity.restorable_houses()
returns table (id uuid, name text, emoji text, deleted_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select h.id, h.name, h.emoji, h.deleted_at
  from identity.houses h
  join identity.members m on m.house_id = h.id
  where h.deleted_at is not null
    and h.deleted_at > now() - interval '30 days'
    and m.user_id = auth.uid()
    and m.role = 'admin'
    and m.removed_reason = 'house_deleted'
    and m.removed_at = h.deleted_at
    and m.deleted_at is null
    and not identity.caller_has_house()
  order by h.deleted_at desc;
$$;

revoke all on function identity.restorable_houses() from public;
grant execute on function identity.restorable_houses() to authenticated;

-- Restores one of those houses. Anything else: HOMI_NOT_RESTORABLE, whatever
-- the reason.
create function identity.restore_house(house uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_member uuid;
begin
  if not exists (select 1 from identity.restorable_houses() r where r.id = house) then
    -- A second admin restoring at the same moment finds it restored: fine.
    if exists (
      select 1 from identity.members m
      where m.house_id = house and m.user_id = auth.uid()
        and m.removed_at is null and m.deleted_at is null
    ) then
      return;
    end if;
    raise exception 'HOMI_NOT_RESTORABLE: this house can''t be restored here'
      using errcode = 'insufficient_privilege';
  end if;

  select m.id into admin_member
  from identity.members m
  where m.house_id = house and m.user_id = auth.uid()
    and m.role = 'admin' and m.removed_reason = 'house_deleted' and m.deleted_at is null
  limit 1;

  perform set_config('homi.acting_member_id', admin_member::text, true);
  perform identity.restore_house_now(house);
  perform set_config('homi.acting_member_id', '', true);
end;
$$;

revoke all on function identity.restore_house(uuid) from public;
grant execute on function identity.restore_house(uuid) to authenticated;

-- ---- Restoring by the product owner, after 30 days ---------------------------------

-- Run in the Supabase SQL editor (docs/runbooks/restore-house.md). No app role
-- may call it.
create function identity.restore_house_by_owner(house uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from identity.houses h where h.id = house and h.deleted_at is not null) then
    raise exception 'HOMI_NOT_RESTORABLE: no deleted house with this id'
      using errcode = 'no_data_found';
  end if;
  perform identity.restore_house_now(house);
end;
$$;

revoke all on function identity.restore_house_by_owner(uuid) from public;
revoke all on function identity.restore_house_by_owner(uuid) from anon, authenticated, service_role;
