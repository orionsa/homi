# Contract: identity module

What `src/modules/identity/index.ts` offers other code after spec 002. Every function takes the request's transaction (`tx`) first, as in spec 001, and validates its input with a Zod schema from `schemas.ts`. Database rules (research R2–R8) enforce the same limits a second time.

Errors: functions throw `IdentityError` with a `code`, which pages and actions translate:

| Code | When |
| --- | --- |
| `not-allowed` | the role may not do this |
| `not-on-allowlist` | creating a house without being on the allowlist |
| `already-in-house` | creating or joining while already a member |
| `invite-invalid` | any invalid invite (one code for every reason, FR-008) |
| `last-admin` | the change would leave no admin |
| `only-login` | the only member with a login tries to leave |
| `name-mismatch` | the typed house name doesn't match when deleting |
| `not-restorable` | the house isn't restorable by this person (any reason) |

## Queries

| Function | Returns | Notes |
| --- | --- | --- |
| `getCurrentMember(tx)` | (existing) member and house, now with the house's `emoji` and `coverPhotoPath` | A signed-in member is never a kid, so no birth date |
| `mayCreateHouse(tx)` | boolean | allowlist |
| `listMembers(tx)` | active members of the caller's house: id, name, photo, colour, role, birth date (kids), has a login | admins, then adults, then kids |
| `getMemberLabels(tx, memberIds)` | map of id → `{ name, photoPath, color, former }` | for other modules showing history; includes removed members, flagged `former`; at most 500 ids; other houses' ids are left out |
| `listPendingInvites(tx)` | id, created by (name), created at, expires at | admins only |
| `previewInvite(tx, token)` | `{ houseName, emoji, inviterName }` or null | hashes the token first; `inviterName` is null if that member is gone |
| `getSetupChecklist(tx)` | unfinished steps for the caller: `you`, and `members` for admins | |
| `listRestorableHouses(tx)` | id, name, emoji, deleted at | |
| `suggestColor(tx)` | 1–12 | the lowest colour no active member uses; 1 if all are used |

## Commands

| Function | Input | Who | Effect | Covers |
| --- | --- | --- | --- | --- |
| `createHouse(tx, input)` | name, emoji?, accentPalette, displayName, color | newcomer on the allowlist | house + admin member | AC-1.2, 1.10 |
| `createInvite(tx)` | — | admin | returns the link once; stores its hash | AC-3.1 |
| `cancelInvite(tx, inviteId)` | | admin | sets cancelled; a link that no longer works is `invite-invalid` | AC-3.2 |
| `acceptInvite(tx, token, input)` | displayName, color? (none: the lowest colour no active member uses, chosen by the database) | newcomer | adult member; link used; returns house and member ids | AC-2.3, 2.5, 2.6 |
| `finishSetupStep(tx, step)` | `you` or `members` | self / admin | marks the step finished | AC-1.6, 1.7 |
| `addKid(tx, input)` | name, color, birthDate? | admin | kid member | AC-3.4 |
| `updateKid(tx, memberId, input)` | name?, color?, birthDate? | admin | | AC-3.4, 4.5 |
| `changeRole(tx, memberId, role)` | `admin` or `adult` | admin, not on themselves | | AC-3.5, 3.6 |
| `removeMember(tx, memberId)` | | admin, not on themselves (they leave) | removed, reason `removed` | AC-3.7, 3.8 |
| `leaveHouse(tx)` | | self (adult or admin) | removed, reason `left` | AC-3.9 |
| `updateMyProfile(tx, input)` | displayName?, color?, language?, theme? | self | replaces `updateMyPreferences` (kept as an alias until its callers move) | AC-4.2, 4.3 |
| `updateHouse(tx, input)` | name?, emoji?, accentPalette? | admin or adult | | AC-4.1 |
| `setMemberPhoto(tx, memberId, path)` / `setHouseCover(tx, path)` | a path already uploaded | self or admin (kids) / any member | | AC-4.4 |
| `deleteHouse(tx, typedName)` | the typed name | admin | soft delete; members removed with it | AC-5.1, 5.2 |
| `restoreHouse(tx, houseId)` | | former admin, under 30 days | | AC-5.3, 5.4 |

## Shared, outside the module

| Where | What |
| --- | --- |
| `src/lib/photos/resize.ts` | browser: picture → WebP or JPEG under 300 KB (research R9) |
| `src/lib/photos/storage.ts` | server: upload to and read from the `photos` bucket with the person's session; path builders |
| `src/ui` | new components: `PhotoPicker`, `ColorPicker`, `PalettePicker`, `EmojiPicker`, `Steps` (progress of the guided steps), `ChecklistCard`, each with gallery entries and tests |
