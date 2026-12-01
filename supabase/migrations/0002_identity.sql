-- Spec 001, T014: the minimal identity tables (data-model.md "identity").
-- Houses and the people in them. Spec 002 adds creating and joining houses,
-- invites and member management; until then houses and members are created
-- only by the seed script (service role).

create schema identity;
grant usage on schema identity to authenticated, service_role;

create table identity.houses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60 and char_length(name) <= 60),
  time_zone text not null default 'Asia/Jerusalem' check (time_zone <> ''),
  accent_palette text not null default 'teal'
    check (accent_palette in ('teal', 'indigo', 'rose', 'amber', 'emerald', 'slate')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  deleted_by uuid
);

create table identity.members (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  user_id uuid references auth.users (id),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 40 and char_length(display_name) <= 40),
  photo_path text,
  color smallint not null check (color between 1 and 12),
  role text not null check (role in ('admin', 'adult', 'kid')),
  language text not null default 'he' check (language in ('he', 'en')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  -- Kids don't sign in.
  constraint kids_have_no_login check (role <> 'kid' or user_id is null)
);

alter table identity.houses
  add foreign key (created_by) references identity.members (id),
  add foreign key (updated_by) references identity.members (id),
  add foreign key (deleted_by) references identity.members (id);

-- One active house per login (phase 1).
create unique index members_one_active_house_per_login
  on identity.members (user_id)
  where user_id is not null and deleted_at is null and removed_at is null;
create index members_house on identity.members (house_id);

-- The standard household rules: isolation, audit columns, no hard delete,
-- audit log. For houses, its own id is the house id.
select platform.enable_household_table('identity.houses');
select platform.enable_household_table('identity.members');

-- In this spec the app can't create houses or members, change houses, or
-- change anything about a member except language and theme (spec 002 adds
-- the rest). The standard policies stay; these permissions narrow them.
revoke insert, update on identity.houses from authenticated;
revoke insert, update on identity.members from authenticated;
grant update (language, theme) on identity.members to authenticated;

-- …and only on their own member row.
create policy members_update_own_row on identity.members
  as restrictive
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
