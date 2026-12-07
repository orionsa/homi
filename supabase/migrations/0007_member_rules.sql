-- Spec 002, T003: who may change members and houses, and a house always has
-- an admin (data-model.md "Who may change what" and "Triggers"; research R3,
-- R4, R6).
--
-- The rules apply to signed-in people (database role `authenticated`). The
-- founding and restoring functions (0008, 0009) and the seed run as other
-- roles, so they pass. Refusals raise errors whose message starts with a code
-- the identity module translates (HOMI_NOT_ALLOWED, HOMI_LAST_ADMIN,
-- HOMI_ONLY_LOGIN).

-- ---- Spec 001's interim rule goes ---------------------------------------------

-- Until now members could change only their own language and theme. The
-- trigger below replaces that rule with the full table.
drop policy members_update_own_row on identity.members;

revoke insert, update on identity.members from authenticated;
-- Admins add kids (check_member_change refuses anything else).
grant insert (house_id, display_name, photo_path, color, role, birth_date)
  on identity.members to authenticated;
grant update (display_name, photo_path, color, language, theme, role, birth_date,
              removed_at, removed_reason)
  on identity.members to authenticated;

-- Adults change the house's look; admins delete it (check_house_change).
grant update (name, emoji, cover_photo_path, accent_palette, deleted_at)
  on identity.houses to authenticated;

-- ---- Who may change a member ------------------------------------------------------

create function identity.check_member_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me uuid;
  admin boolean;
  profile_changed boolean;
begin
  -- For everyone, the seed included: a birth date can't be in the future.
  if new.birth_date > current_date then
    raise exception 'HOMI_INVALID: a birth date can''t be in the future'
      using errcode = 'check_violation';
  end if;

  if current_user <> 'authenticated' then
    return new;
  end if;

  me := platform.current_member_id();
  admin := identity.is_admin_of(new.house_id);

  if tg_op = 'INSERT' then
    -- Only admins add members directly, and only kids. Adults join with a link.
    if not admin or new.role <> 'kid' then
      raise exception 'HOMI_NOT_ALLOWED: only admins add members, and only kids'
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  -- Nobody moves a member, changes their login, or changes a removed member.
  if new.house_id is distinct from old.house_id
     or new.user_id is distinct from old.user_id
     or old.removed_at is not null
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'HOMI_NOT_ALLOWED: this member can''t be changed'
      using errcode = 'insufficient_privilege';
  end if;

  profile_changed := new.display_name is distinct from old.display_name
    or new.photo_path is distinct from old.photo_path
    or new.color is distinct from old.color;

  if old.id = me then
    -- Yourself: your profile, language and look, and leaving.
    if new.role is distinct from old.role or new.birth_date is distinct from old.birth_date then
      raise exception 'HOMI_NOT_ALLOWED: you can''t change your own role'
        using errcode = 'insufficient_privilege';
    end if;
    if new.removed_at is not null then
      if new.removed_reason is distinct from 'left' then
        raise exception 'HOMI_NOT_ALLOWED: you leave a house, nobody removes you here'
          using errcode = 'insufficient_privilege';
      end if;
      if not exists (
        select 1 from identity.members o
        where o.house_id = old.house_id and o.id <> old.id and o.user_id is not null
          and o.removed_at is null and o.deleted_at is null
      ) then
        raise exception 'HOMI_ONLY_LOGIN: the only member with a login can''t leave'
          using errcode = 'insufficient_privilege';
      end if;
    end if;
    return new;
  end if;

  -- Someone else: admins only.
  if not admin then
    raise exception 'HOMI_NOT_ALLOWED: only admins change other members'
      using errcode = 'insufficient_privilege';
  end if;

  if old.role = 'kid' then
    -- A kid's profile and birth date; kids stay kids and have no language or look.
    if new.role <> 'kid'
       or new.language is distinct from old.language
       or new.theme is distinct from old.theme then
      raise exception 'HOMI_NOT_ALLOWED: kids stay kids'
        using errcode = 'insufficient_privilege';
    end if;
  else
    -- An adult or admin: only their role (admin or adult), or removing them.
    if profile_changed
       or new.language is distinct from old.language
       or new.theme is distinct from old.theme
       or new.birth_date is distinct from old.birth_date
       or new.role = 'kid' then
      raise exception 'HOMI_NOT_ALLOWED: only they change their own profile'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.removed_at is not null and new.removed_reason is distinct from 'removed' then
    raise exception 'HOMI_NOT_ALLOWED: an admin removes, a member leaves'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

create trigger check_member_change
  before insert or update on identity.members
  for each row execute function identity.check_member_change();

-- ---- Who removed a member ------------------------------------------------------

-- Sets removed_by from the current member when someone is removed, keeps the
-- reason consistent, and clears both when a member comes back (restoring a
-- house, 0009). Runs for every role, so the seed and functions get it too.
create function identity.stamp_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.removed_at is null then
    new.removed_reason := null;
    new.removed_by := null;
  elsif old.removed_at is null then
    new.removed_reason := coalesce(new.removed_reason, 'removed');
    new.removed_by := platform.current_member_id();
  else
    new.removed_reason := old.removed_reason;
    new.removed_by := old.removed_by;
  end if;
  return new;
end;
$$;

create trigger stamp_removed
  before update on identity.members
  for each row execute function identity.stamp_removed();

-- ---- A house always has an admin ------------------------------------------------

-- After an active admin stops being one (demoted, removed, left), lock the
-- house and count its active admins. The lock queues two admins acting at the
-- same moment; the second count then sees the first change and refuses
-- (research R4). A deleted house has no members left, so it isn't checked.
create function identity.keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (old.role = 'admin' and old.removed_at is null and old.deleted_at is null) then
    return null;
  end if;
  if new.role = 'admin' and new.removed_at is null and new.deleted_at is null then
    return null;
  end if;

  perform 1 from identity.houses h where h.id = new.house_id for update;

  if exists (select 1 from identity.houses h where h.id = new.house_id and h.deleted_at is not null) then
    return null;
  end if;

  if not exists (
    select 1 from identity.members m
    where m.house_id = new.house_id and m.role = 'admin'
      and m.removed_at is null and m.deleted_at is null
  ) then
    raise exception 'HOMI_LAST_ADMIN: make another adult admin first'
      using errcode = 'insufficient_privilege';
  end if;
  return null;
end;
$$;

create trigger keep_an_admin
  after update of role, removed_at, deleted_at on identity.members
  for each row execute function identity.keep_an_admin();

-- ---- Who may change a house -----------------------------------------------------------

-- Adults and admins change name, emoji, cover photo and palette (column
-- grants above). Only admins delete; restoring goes through
-- identity.restore_house (0009).
create function identity.check_house_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.deleted_at is distinct from old.deleted_at then
    if old.deleted_at is not null then
      raise exception 'HOMI_NOT_ALLOWED: a house is restored through restore_house'
        using errcode = 'insufficient_privilege';
    end if;
    if not identity.is_admin_of(old.id) then
      raise exception 'HOMI_NOT_ALLOWED: only admins delete a house'
        using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

create trigger check_house_change
  before update on identity.houses
  for each row execute function identity.check_house_change();
