-- Spec 012, T012: the house's look, its release switch, and the visitors' read
-- rule (data-model.md; research R4).
--
-- Nothing in the app reads any of this yet. The code that does comes in the
-- next pull request (T013): after a merge the code and the migration go live
-- in either order, and every page reads the house, so asking for a column
-- that isn't there yet would break every page.

-- ---- The house's look -------------------------------------------------------------

-- Every house that exists is on Ocean (AC-2.4). `accent_palette` stays as it
-- is, so turning the switch off brings the old colour back (AC-6.3); T016
-- removes it. A check, not an enum, like accent_palette.
alter table identity.houses
  add column look text not null default 'ocean'
    constraint houses_look_check check (look in ('ocean', 'night'));

-- The table's rules decide the rest: only an adult of the house (AC-2.5).
grant update (look) on identity.houses to authenticated;

-- ---- Creating a house with a look -----------------------------------------------------

-- The same as the five-argument version (0008), plus the look. That one stays
-- until T016, because the code running during a deploy still calls it, and
-- makes a house on Ocean. No argument has a default, so a call with five can
-- only mean the old one.
create function identity.create_house(
  house_name text,
  house_emoji text,
  house_accent_palette text,
  house_look text,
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
  insert into identity.houses (id, name, emoji, accent_palette, look)
  values (new_house, house_name, house_emoji, coalesce(house_accent_palette, 'teal'),
          coalesce(house_look, 'ocean'));
  insert into identity.members (id, house_id, user_id, display_name, color, role)
  values (new_member, new_house, auth.uid(), member_display_name, member_color, 'admin');
  perform set_config('homi.acting_member_id', '', true);

  return query select new_house, new_member;
end;
$$;

revoke all on function identity.create_house(text, text, text, text, text, smallint) from public;
grant execute on function identity.create_house(text, text, text, text, text, smallint)
  to authenticated;

-- ---- The release switch, and what visitors may read ----------------------------------

insert into platform.release_switches (feature) values ('look') on conflict do nothing;

-- Signed-out people see the new look too once it's on (AC-6.2), so they may
-- read this one switch: its name and its value, and no other feature's.
grant select (feature, enabled_in_production) on platform.release_switches to anon;
create policy release_switches_select_look on platform.release_switches
  for select to anon
  using (feature = 'look');
