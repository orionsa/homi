# Data model: Foundation

What this feature adds to the database. Project-wide conventions are in [docs/architecture/data-model.md](../../docs/architecture/data-model.md); the reasons are in [research.md](research.md) R2, R10 and R11.

## Schemas created

`platform` (shared infrastructure) and `identity` (first household schema). The other household schemas (`tasks`, `finance`, `shopping`, `documents`, `notifications`) are created by their own specs.

## Standard household columns

Every household table has these columns, added by its migration and checked by the convention test:

| Column | Type | Set by |
| --- | --- | --- |
| `id` | `uuid` primary key, default `gen_random_uuid()` | Database |
| `house_id` | `uuid not null` → `identity.houses(id)` | App (validated by RLS) |
| `created_at`, `updated_at` | `timestamptz not null` | Trigger |
| `created_by`, `updated_by` | `uuid` → `identity.members(id)`, null for system jobs | Trigger, from the signed-in member |
| `deleted_at` | `timestamptz` | App (soft delete) |
| `deleted_by` | `uuid` → `identity.members(id)` | Trigger, when `deleted_at` changes |

`identity.houses` uses `id` as its own house id (it has no `house_id` column); the convention test knows this one exception.

## platform

### `platform.audit_log`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `bigint` identity | Ordered |
| `house_id` | `uuid not null` | Copied from the changed row |
| `table_name` | `text not null` | `schema.table` |
| `row_id` | `uuid not null` | |
| `action` | `text not null` | `insert` / `update` / `soft_delete` / `restore` |
| `before` | `jsonb` | Changed columns only; null on insert |
| `after` | `jsonb` | Changed columns only |
| `actor_member_id` | `uuid` | Null for system jobs |
| `at` | `timestamptz not null default now()` | |

Rules: append-only (no update or delete for any role). RLS lets members read their own house's entries (for the "who changed what" views in later specs).

### `platform.release_switches`

| Column | Type | Notes |
| --- | --- | --- |
| `feature` | `text` primary key | For example `foundation`, `houses-and-members` |
| `enabled_in_production` | `boolean not null default false` | |
| `updated_at` | `timestamptz not null default now()` | |

Not a household table (global). Readable by signed-in users; writable only from the Supabase dashboard (no app role can write).

### `platform.job_runs`

| Column | Type | Notes |
| --- | --- | --- |
| `job` | `text` primary key | For example `heartbeat` |
| `last_started_at`, `last_finished_at` | `timestamptz` | |
| `last_status` | `text` | `ok` / `error` |

Written only by the service role (jobs). Not a household table.

### `platform.sign_in_failures`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `bigint` identity | |
| `email_hash` | `text not null` | SHA-256 of the trimmed, lower-cased email, 64 hex characters; never the email |
| `failed_at` | `timestamptz not null default now()` | |

One row per failed password sign-in (T031, AC-7.8). Not a household table and has no audit columns: it's written before anyone is signed in. No role can read or write it directly; a signed-out visitor (`anon`) can only call `platform.sign_in_blocked(email_hash)` (5 or more failures in the last 15 minutes) and `platform.record_sign_in_failure(email_hash)`. Rows are never updated or deleted; production has no password sign-in, so it only grows when test logins are mistyped.

### Functions and triggers

| Name | Kind | Purpose |
| --- | --- | --- |
| `platform.current_member_id()` | function, `security definer`, stable | The active (not removed, not deleted) member of the signed-in user, or null |
| `platform.is_member_of(house uuid)` | function, `security definer`, stable | True if the signed-in user is an active member of that house |
| `platform.stamp_audit_columns()` | trigger, before insert/update | Sets `created_*` / `updated_*`, and `deleted_by` when `deleted_at` is set; ignores client-supplied values |
| `platform.block_hard_delete()` | trigger, before delete | Raises an error; nothing is ever physically deleted |
| `platform.write_audit_log()` | trigger, after insert/update | Writes the audit entry; classifies `deleted_at` null→value as `soft_delete` and value→null as `restore` |
| `platform.enable_household_table(t regclass)` | function (migrations only) | Enables RLS; creates select / insert / update policies using `is_member_of(house_id)`; revokes `delete`; attaches the three triggers |
| `platform.house_is_deleted(house uuid)` | function, `security definer`, stable | True if the house is soft-deleted; used to refuse restoring a row while its house is deleted (added in T013) |

## identity (minimal in this spec; spec 002 extends it)

### `identity.houses`

| Column | Type | Notes |
| --- | --- | --- |
| standard columns | | `id` is the house id |
| `name` | `text not null` | 1–60 characters |
| `time_zone` | `text not null default 'Asia/Jerusalem'` | IANA name |
| `accent_palette` | `text not null default 'teal'` | One of the 6 palette ids |

### `identity.members`

| Column | Type | Notes |
| --- | --- | --- |
| standard columns | | |
| `user_id` | `uuid` → `auth.users(id)`, nullable | Null for kids |
| `display_name` | `text not null` | 1–40 characters |
| `photo_path` | `text` | Storage path; unused until spec 002 |
| `color` | `smallint not null` | 1–12 (member palette index) |
| `role` | `text not null` | `admin` / `adult` / `kid`; kids must have null `user_id` |
| `language` | `text not null default 'he'` | `he` / `en` |
| `theme` | `text not null default 'system'` | `system` / `light` / `dark` |
| `removed_at` | `timestamptz` | Removal from the house (spec 002) |

**Constraints**

- A unique index on `user_id` where `user_id is not null and deleted_at is null and removed_at is null` enforces one active house per login (phase 1).
- A check that `role = 'kid'` implies `user_id is null`.

**Policies beyond the standard ones (this spec)**

- A member may update only their own `language` and `theme`. All other member changes come in spec 002. (Built as a restrictive "own row" update policy plus update permission on just those two columns.)
- Inserting houses and members happens only through the seed script (service role) in this spec.

## Seed data (local and test only)

| House | Member | Role | Login |
| --- | --- | --- | --- |
| Test House A | Admin A | admin | `admin.a@example.com` |
| Test House A | Adult A | adult | `adult.a@example.com` |
| Test House A | Kid A | kid | none |
| Test House B | Admin B | admin | `admin.b@example.com` |
| none | No-House User | — | `nohouse@example.com` (for AC-1.8) |

Running the seed again puts this back, also after manual testing on the test address moved the logins around: a house made while testing whose people with a login are all seed logins is deleted, and a seed login's other memberships end as "left", before the members above are restored (`putLoginsBack` in `scripts/seed.ts`). Houses with someone else's login in them stay.

Passwords come from `TEST_USER_PASSWORD` in each environment's private settings (see [contracts/environment.md](contracts/environment.md)), never from the repository.
