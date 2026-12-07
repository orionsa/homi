-- Spec 002, T012: someone joining with an invite link gets a member colour
-- no active member of the house uses yet (spec edge case "duplicate colours",
-- research R12), which the "you" step then preselects (AC-2.3, AC-1.4).
--
-- The joiner can't see the house's members before they join, so the app
-- can't choose the colour; accept_invite now does when it's given none.
-- Same signature and checks as in 0008; only the colour changed.

create or replace function identity.accept_invite(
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
  chosen_color smallint := member_color;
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

  -- No colour given: the lowest one no active member uses, or 1 if all 12 are taken.
  if chosen_color is null then
    select coalesce(min(c), 1)::smallint into chosen_color
    from generate_series(1, 12) as c
    where not exists (
      select 1 from identity.members m
      where m.house_id = invite.house_id and m.color = c
        and m.removed_at is null and m.deleted_at is null
    );
  end if;

  perform set_config('homi.acting_member_id', new_member::text, true);
  insert into identity.members (id, house_id, user_id, display_name, color, role)
  values (new_member, invite.house_id, auth.uid(), member_display_name, chosen_color, 'adult');
  update identity.invites set used_at = now(), used_by = new_member where id = invite.id;
  perform set_config('homi.acting_member_id', '', true);

  return new_member;
end;
$$;

revoke all on function identity.accept_invite(bytea, text, smallint) from public;
grant execute on function identity.accept_invite(bytea, text, smallint) to authenticated;
