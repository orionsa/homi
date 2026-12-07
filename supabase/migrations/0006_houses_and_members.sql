-- Spec 002, T002: the new house and member fields, invite links, setup steps,
-- the allowlist of people who may create a house, and the `houses` release
-- switch (specs/002-houses-and-members/data-model.md; research R1, R5, R6, R10).
--
-- Who may change members and houses comes in 0007; creating and joining
-- houses in 0008; deleting and restoring in 0009.

-- ---- Houses and members: new fields ------------------------------------------

alter table identity.houses
  -- One emoji; the app checks it's a single emoji (research R12).
  add column emoji text check (emoji is null or char_length(emoji) between 1 and 16),
  -- A path in the `photos` bucket (0010).
  add column cover_photo_path text check (cover_photo_path is null or cover_photo_path <> '');

alter table identity.members
  add column birth_date date,
  add column removed_by uuid references identity.members (id),
  add column removed_reason text check (removed_reason in ('removed', 'left', 'house_deleted'));

-- Members removed before this spec (none in production) were removed by someone.
update identity.members set removed_reason = 'removed'
where removed_at is not null and removed_reason is null;

alter table identity.members
  -- Only kids have a birth date.
  add constraint birth_date_kids_only check (role = 'kid' or birth_date is null),
  -- A reason exactly when removed.
  add constraint removed_reason_when_removed check ((removed_at is null) = (removed_reason is null));

-- ---- Who is an admin -----------------------------------------------------------

-- True when the signed-in person is an active admin of the house. Like
-- platform.is_member_of, it reads members with the owner's rights, so it works
-- inside row-level security rules on identity.members itself.
create function identity.is_admin_of(house uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from identity.members m
    where m.user_id = auth.uid()
      and m.house_id = house
      and m.role = 'admin'
      and m.removed_at is null
      and m.deleted_at is null
  );
$$;

revoke all on function identity.is_admin_of(uuid) from public;
grant execute on function identity.is_admin_of(uuid) to authenticated, service_role;

-- ---- Invite links ------------------------------------------------------------------

-- One row per link. Only the SHA-256 hash of the link's token is stored, so a
-- copy of the database holds no working links (research R5).
create table identity.invites (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  expires_at timestamptz not null default now() + interval '7 days',
  cancelled_at timestamptz,
  cancelled_by uuid references identity.members (id),
  used_at timestamptz,
  used_by uuid references identity.members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  constraint cancelled_together check ((cancelled_at is null) = (cancelled_by is null)),
  constraint used_together check ((used_at is null) = (used_by is null))
);

create index invites_house on identity.invites (house_id);

select platform.enable_household_table('identity.invites');

-- Admins make links (house and token hash only; the expiry is always 7 days)
-- and cancel them. Using a link happens only in identity.accept_invite (0008).
revoke insert, update on identity.invites from authenticated;
grant insert (house_id, token_hash) on identity.invites to authenticated;
grant update (cancelled_at) on identity.invites to authenticated;

-- Separate rules for reading, adding and cancelling: no rule ever covers
-- deleting (spec 001's convention test).
create policy invites_admins_read on identity.invites
  as restrictive
  for select to authenticated
  using (identity.is_admin_of(house_id));
create policy invites_admins_add on identity.invites
  as restrictive
  for insert to authenticated
  with check (identity.is_admin_of(house_id));
create policy invites_admins_cancel on identity.invites
  as restrictive
  for update to authenticated
  using (identity.is_admin_of(house_id))
  with check (identity.is_admin_of(house_id));

-- Cancelling records who cancelled; a cancelled link stays cancelled.
create function identity.stamp_invite_cancel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.cancelled_at is distinct from old.cancelled_at then
    if old.cancelled_at is not null then
      raise exception 'HOMI_NOT_ALLOWED: a cancelled invite stays cancelled'
        using errcode = 'insufficient_privilege';
    end if;
    new.cancelled_by := platform.current_member_id();
  end if;
  return new;
end;
$$;

create trigger stamp_invite_cancel
  before update on identity.invites
  for each row execute function identity.stamp_invite_cancel();

-- ---- Setup steps -------------------------------------------------------------------

-- One row per finished onboarding step (research R10). "you" belongs to one
-- member; "members" to the house. Later specs add their steps to the check.
create table identity.setup_steps (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  step text not null check (step in ('you', 'members')),
  member_id uuid references identity.members (id),
  finished_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  constraint personal_steps_have_a_member check ((step = 'you') = (member_id is not null))
);

create unique index setup_steps_once
  on identity.setup_steps (house_id, step, member_id) nulls not distinct;

select platform.enable_household_table('identity.setup_steps');

-- A finished step is only ever added.
revoke insert, update on identity.setup_steps from authenticated;
grant insert (house_id, step, member_id) on identity.setup_steps to authenticated;

create policy setup_steps_own_or_admin on identity.setup_steps
  as restrictive
  for insert to authenticated
  with check (
    (step = 'you' and member_id = platform.current_member_id())
    or (step = 'members' and identity.is_admin_of(house_id))
  );

-- ---- Who may create a house (research R1) ----------------------------------

-- Email addresses, in lower case, of people allowed to create a house. Kept
-- per environment and edited by the product owner in the Supabase dashboard
-- (docs/runbooks/house-creators.md); never in the repository. Not a
-- household table: it belongs to no house.
create table platform.house_creators (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  added_at timestamptz not null default now()
);

alter table platform.house_creators enable row level security;
revoke all on platform.house_creators from anon, authenticated, service_role;

-- True when the signed-in person's email is on the list. The app sets the
-- email in the request's claims from the confirmed sign-in (withUserTransaction).
create function platform.may_create_house()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from platform.house_creators c
    where c.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function platform.may_create_house() from public;
grant execute on function platform.may_create_house() to authenticated, service_role;

-- ---- Release switch ----------------------------------------------------------------

insert into platform.release_switches (feature) values ('houses') on conflict do nothing;
