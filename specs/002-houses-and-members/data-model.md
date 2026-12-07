# Data model: Houses and members

Changes to the `identity` and `platform` schemas for spec 002, on top of spec 001's [data-model.md](../001-foundation/data-model.md). Every household table follows spec 001's conventions through `platform.enable_household_table()`: house isolation, audit columns, soft delete, audit log and no hard delete. Exact SQL is written in the tasks; this file fixes the fields, rules and states.

## identity.houses (changed)

| Field | Type | Rule |
| --- | --- | --- |
| `name` | text | existing: 1–60 characters, not only spaces |
| `emoji` | text, null | **new**: at most 16 characters; the app checks it's a single emoji (research R12) |
| `cover_photo_path` | text, null | **new**: a path in the `photos` bucket under `<house id>/house/` |
| `accent_palette` | text | existing: `teal`, `indigo`, `rose`, `amber`, `emerald`, `slate` |
| `time_zone` | text | existing: `Asia/Jerusalem`, not editable (FR-020) |
| `deleted_at`, `deleted_by` | | existing; set by admins only (research R3) |

Signed-in people may update only `name`, `emoji`, `cover_photo_path`, `accent_palette` and `deleted_at`. Inserts come only from `identity.create_house`.

## identity.members (changed)

| Field | Type | Rule |
| --- | --- | --- |
| `user_id` | uuid, null | existing; null for kids |
| `display_name` | text | existing: 1–40 characters |
| `photo_path` | text, null | existing; a path under `<house id>/members/<member id>/` |
| `color` | smallint | existing: 1–12 |
| `role` | text | existing: `admin`, `adult`, `kid`; kids have no login |
| `birth_date` | date, null | **new**: kids only (`role = 'kid' or birth_date is null`); not in the future |
| `language`, `theme` | text | existing |
| `removed_at` | timestamptz, null | existing |
| `removed_by` | uuid, null → members | **new**: who removed them; themselves when leaving; the deleting admin for `house_deleted` |
| `removed_reason` | text, null | **new**: `removed`, `left`, `house_deleted`; set exactly when `removed_at` is set |

Existing rule kept: at most one active member (not removed, not deleted) per login.

**States of a member**

```text
            (joins, is added, or founds a house)
                         │
                         ▼
                      active ──── removed by an admin ──▶ removed (reason "removed")
                       │   │
                       │   └──── leaves ────────────────▶ removed (reason "left")
                       │
                       └──── house deleted ─────────────▶ removed (reason "house_deleted")
                                                              │
                             house restored, no other house ◀─┘  (kids always come back)
```

A removed member never becomes active again in any other way. Someone removed or who left is invited again as a new member (spec edge case).

**Who may change what** (enforced by `identity.check_member_change`, research R3; the app checks the same first):

| Change | Self | Admin, on others | Adult, on others |
| --- | --- | --- | --- |
| display name, photo, colour | yes | kids only | no |
| language, look | yes | no | no |
| birth date | no | kids only | no |
| role (admin ↔ adult) | no | adults and admins, not kids | no |
| removed (reason `removed`) | no | anyone | no |
| removed (reason `left`) | yes, unless the only member with a login | no | no |
| add a member | no | kids only | no |

Plus `identity.keep_an_admin` (research R4): no change may leave an existing house without an active admin.

## identity.invites (new, household table)

| Field | Type | Rule |
| --- | --- | --- |
| `house_id` | uuid → houses | |
| `token_hash` | bytea, unique | SHA-256 of the token in the link; the token itself is never stored |
| `expires_at` | timestamptz | `created_at` + 7 days |
| `cancelled_at`, `cancelled_by` | timestamptz, uuid → members, null | set together, by an admin |
| `used_at`, `used_by` | timestamptz, uuid → members, null | set together, only by `identity.accept_invite` |
| `created_by` | uuid → members | the inviting admin (standard audit column) |

Read, created and cancelled only by admins of the house (restrictive policies). A link is **valid** when it isn't used, cancelled, expired or soft-deleted and its house isn't deleted. **Pending** (AC-3.2) means valid.

## identity.setup_steps (new, household table)

| Field | Type | Rule |
| --- | --- | --- |
| `house_id` | uuid → houses | |
| `step` | text | `you` or `members` in this spec; later specs extend the check |
| `member_id` | uuid → members, null | set for personal steps (`you`), null for house steps (`members`) |
| `finished_at` | timestamptz | |

Unique per house, step and member (`nulls not distinct`). A row means "finished"; the checklist shows the steps without a row. Members insert only their own `you` row; admins insert the house's `members` row.

## platform.house_creators (new, not a household table)

| Field | Type | Rule |
| --- | --- | --- |
| `email` | text, primary key | lower case (`email = lower(email)`) |
| `added_at` | timestamptz | default now |

Row-level security on, with no policies and no grants to app roles: only the product owner (Supabase dashboard) and `platform.may_create_house()` read it. Not in the household schemas, so spec 001's convention test doesn't apply. Seeded locally and in test with `nohouse@example.com` only.

## platform.release_switches (new row)

`houses`, off (FR-027).

## Functions

| Function | Who may call | What it does |
| --- | --- | --- |
| `platform.current_member_id()` | (existing) | falls back to the transaction setting `homi.acting_member_id` when the caller has no active member (research R8) |
| `platform.may_create_house()` | signed in | true when the caller's email is in `house_creators` |
| `identity.is_admin_of(house)` | signed in | true when the caller is an active admin of the house |
| `identity.create_house(name, emoji, accent_palette, display_name, color)` | signed in | allowlist + no house → inserts house and admin member; returns both ids |
| `identity.invite_preview(token_hash)` | signed in | for a valid link: house name, emoji, inviter's name; otherwise no row |
| `identity.accept_invite(token_hash, display_name, color)` | signed in | no house + valid link (locked) → inserts adult member, marks the link used; returns the member id. A null colour gets the lowest one no active member uses (migration 0011, T012) |
| `identity.restorable_houses()` | signed in | houses deleted under 30 days ago where the caller was an admin removed with the house, while the caller has no house |
| `identity.restore_house(house)` | signed in | the same checks, then restores (research R7) |
| `identity.restore_house_by_owner(house)` | no app role (SQL editor) | restores without the 30-day and caller checks |

All are `security definer` with `set search_path = ''`, revoked from `public`, granted as listed. They raise named errors (`HOMI_NOT_ALLOWED`, `HOMI_ALREADY_IN_HOUSE`, `HOMI_LAST_ADMIN`, `HOMI_ONLY_LOGIN`, …), which the module maps to translated messages.

## Triggers

| Trigger | On | Does |
| --- | --- | --- |
| `check_member_change` | members, before insert or update, role `authenticated` only | the table above |
| `keep_an_admin` | members, after update of role, `removed_at`, `deleted_at` | locks the house, refuses if no active admin is left (skipped for deleted houses) |
| `stamp_removed` | members, before update | sets `removed_by` from the current member; clears reason and remover when `removed_at` is cleared |
| `check_house_change` | houses, before update, role `authenticated` only | `deleted_at` changes by admins only; restoring only through `restore_house` |
| `remove_members_with_house` | houses, after update when `deleted_at` is set | marks active members removed with reason `house_deleted` |

## Storage: bucket `photos`

| Setting | Value |
| --- | --- |
| public | no |
| file size limit | 300 KB |
| allowed types | `image/webp`, `image/jpeg` |

Policies on `storage.objects` for this bucket. The first folder of the path is the house id:

| Action | Allowed when |
| --- | --- |
| read | `platform.is_member_of(house)` |
| upload `…/members/<member>/…` | the member is the caller, or the caller is an admin and the member is a kid of the house |
| upload `…/house/…` | `platform.is_member_of(house)` |
| update, delete | never (old photos stay, research R9) |

## What spec 001's tables and tests need

- `identity.members_update_own_row` (spec 001's interim policy) is dropped, and its column grant widened, in the same migration that adds `check_member_change`.
- The convention test picks up `invites` and `setup_steps` automatically. The isolation tests gain both tables and the bucket.
- Generated database types (`src/lib/db/types.ts`) are regenerated.
- The architecture [data-model.md](../../docs/architecture/data-model.md) identity section is updated in the task that adds the tables.
