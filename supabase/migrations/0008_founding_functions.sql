-- Spec 002, T004: creating a house and joining one with an invite link
-- (data-model.md "Functions"; research R2, R5, R8).
--
-- A newcomer isn't a member of any house yet, so the household rules can't
-- let them write to one. These functions do the whole step themselves and
-- check everything first. They run with their owner's rights
-- (security definer), have an empty search_path, and are granted only to
-- signed-in people. The identity schema isn't exposed through Supabase's API,
-- so only Homi's server code calls them.

-- ---- "Who did it" for the founding changes (research R8) ---------------------

-- While a house is created or joined, the new member doesn't exist yet when
-- the first rows are written. These functions set `homi.acting_member_id` (for
-- their own transaction only) so the audit columns and audit log name the new
-- member. Without an active member, current_member_id falls back to it.
create or replace function platform.current_member_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  found uuid;
begin
  select m.id into found
  from identity.members m
  where m.user_id = auth.uid()
    and m.removed_at is null
    and m.deleted_at is null
  limit 1;
  if found is null then
    found := nullif(current_setting('homi.acting_member_id', true), '')::uuid;
  end if;
  return found;
end;
$$;

-- A house's first rows are stamped with its first member, who is added right
-- after the house: these two references are checked when the transaction
-- commits instead of row by row.
alter table identity.houses
  alter constraint houses_created_by_fkey deferrable initially deferred,
  alter constraint houses_updated_by_fkey deferrable initially deferred;

-- ---- Is the signed-in person already in a house? -----------------------------

create function identity.caller_has_house()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from identity.members m
    where m.user_id = auth.uid() and m.removed_at is null and m.deleted_at is null
  );
$$;

revoke all on function identity.caller_has_house() from public;

-- ---- Creating a house ------------------------------------------------------------------

-- The house and its first member, the admin. Refuses someone not on the
-- allowlist (HOMI_NOT_ON_ALLOWLIST) or already in a house
-- (HOMI_ALREADY_IN_HOUSE). Field rules are the tables' own checks.
create function identity.create_house(
  house_name text,
  house_emoji text,
  house_accent_palette text,
  member_display_name text,
  member_color smallint
)
returns table (house_id uuid, member_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_house uuid := gen_random_uuid();
  new_member uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'HOMI_NOT_ALLOWED: sign in first' using errcode = 'insufficient_privilege';
  end if;
  if not platform.may_create_house() then
    raise exception 'HOMI_NOT_ON_ALLOWLIST: not allowed to create a house'
      using errcode = 'insufficient_privilege';
  end if;
  if identity.caller_has_house() then
    raise exception 'HOMI_ALREADY_IN_HOUSE: already a member of a house'
      using errcode = 'insufficient_privilege';
  end if;

  perform set_config('homi.acting_member_id', new_member::text, true);
  insert into identity.houses (id, name, emoji, accent_palette)
  values (new_house, house_name, house_emoji, coalesce(house_accent_palette, 'teal'));
  insert into identity.members (id, house_id, user_id, display_name, color, role)
  values (new_member, new_house, auth.uid(), member_display_name, member_color, 'admin');
  perform set_config('homi.acting_member_id', '', true);

  return query select new_house, new_member;
end;
$$;

revoke all on function identity.create_house(text, text, text, text, smallint) from public;
grant execute on function identity.create_house(text, text, text, text, smallint) to authenticated;

-- ---- What an invite link shows ------------------------------------------------------

-- For a valid link: the house's name and emoji and the inviting admin's name.
-- For any invalid link (used, cancelled, expired, deleted, its house deleted,
-- or unknown): no row, so every case looks the same (FR-008).
create function identity.invite_preview(link_token_hash bytea)
returns table (house_name text, house_emoji text, inviter_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select h.name, h.emoji, m.display_name
  from identity.invites i
  join identity.houses h on h.id = i.house_id
  left join identity.members m on m.id = i.created_by
  where i.token_hash = link_token_hash
    and i.used_at is null
    and i.cancelled_at is null
    and i.expires_at > now()
    and i.deleted_at is null
    and h.deleted_at is null
    and auth.uid() is not null;
$$;

revoke all on function identity.invite_preview(bytea) from public;
grant execute on function identity.invite_preview(bytea) to authenticated;

-- ---- Joining with an invite link ---------------------------------------------------

-- Adds the signed-in person to the link's house as an adult and uses the
-- link up. The link's row is locked, so of two people joining at once only
-- the first gets in; the second finds it used (HOMI_INVITE_INVALID).
create function identity.accept_invite(
  link_token_hash bytea,
  member_display_name text,
  member_color smallint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite record;
  new_member uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'HOMI_NOT_ALLOWED: sign in first' using errcode = 'insufficient_privilege';
  end if;
  if identity.caller_has_house() then
    raise exception 'HOMI_ALREADY_IN_HOUSE: already a member of a house'
      using errcode = 'insufficient_privilege';
  end if;

  select i.id, i.house_id into invite
  from identity.invites i
  join identity.houses h on h.id = i.house_id
  where i.token_hash = link_token_hash
    and i.used_at is null
    and i.cancelled_at is null
    and i.expires_at > now()
    and i.deleted_at is null
    and h.deleted_at is null
  for update of i;

  if not found then
    raise exception 'HOMI_INVITE_INVALID: this invite link no longer works'
      using errcode = 'insufficient_privilege';
  end if;

  perform set_config('homi.acting_member_id', new_member::text, true);
  insert into identity.members (id, house_id, user_id, display_name, color, role)
  values (new_member, invite.house_id, auth.uid(), member_display_name, member_color, 'adult');
  update identity.invites set used_at = now(), used_by = new_member where id = invite.id;
  perform set_config('homi.acting_member_id', '', true);

  return new_member;
end;
$$;

revoke all on function identity.accept_invite(bytea, text, smallint) from public;
grant execute on function identity.accept_invite(bytea, text, smallint) to authenticated;
