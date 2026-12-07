---
description: "Tasks for spec 002 — Houses and members"
---

# Tasks: Houses and members

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/identity-module.md](contracts/identity-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV). Every acceptance criterion of this spec appears in the name of at least one automated test, written **with the spec number first**: `"002 AC-2.4 an expired link shows one message"` (research R13). `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked. No manual-only exceptions are expected.

**Organization**: one task = one pull request on branch `002-houses-and-members/<task-id>`. Phases follow the plan's build order: database and plumbing first (no screens, safe in production without the switch), then the user stories in priority order. User Story 6 (roles enforced everywhere) has no screens of its own: its criteria are covered by the database tasks (Phase 2) and the module tests in each story.

**Migrations**: the plan listed four new migrations (0006–0009); they're split into five (0006–0010) so each database task is one reviewable change.

**Shipped together** (product owner, 2026-12-07): T002–T005 in one pull request (branch `002-houses-and-members/T002-T005`), T006–T008 in another, T010–T011 (all of User Story 1) in a third, T012–T013 (all of User Story 2) in a fourth, and T014–T015 (all of User Story 3) in a fifth, to save merge waits. Each task keeps its own block, tests and manual steps.

**Release switch**: every new screen is behind `houses` from T011 on (FR-027). Locally and on previews it's always on.

**How to read a task**: the checklist line says what and where; the indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

**Purpose**: test names that tell specs apart, and coverage checked task by task.

- [x] T001 Teach the acceptance-coverage check about spec numbers and task-by-task coverage in scripts/check-ac.ts
  - **Blocked by**: none (ships with this tasks.md, because adding a `tasks.md` turns the check on for spec 002)
  - **Covers**: none of this spec's criteria (it makes SC-007 measurable)
  - **Files**: scripts/check-ac.ts, scripts/check-ac.test.ts, docs/architecture/decisions.md (#54), docs/architecture/architecture.md (change log), README.md
  - **Acceptance criteria**:
    - An id preceded by a spec number and a space (`002 AC-1.1`) counts only for that spec; a bare id (`AC-1.1`) counts only for spec 001. Database test descriptions may start with the spec number too.
    - In a spec with a `tasks.md`, a criterion must have a test once a ticked task (`- [x] T…`) lists it on its **Covers** line, and every criterion once every task is ticked. Criteria no ticked task covers yet are reported as "not built yet", without failing.
    - Spec 001 (all tasks ticked) is checked exactly as before; a spec without `tasks.md` is still skipped (decision #53).
  - **Tests**: unit: spec-prefixed names count for their spec only, bare names for 001 only; SQL descriptions with a prefix; Covers parsed from ticked tasks only; everything required once all tasks are ticked; "not built yet" doesn't fail.
  - **How to test manually**: `npm run check:ac`: spec 001 says "Every criterion is covered"; spec 002 lists all 41 criteria as "Not built yet" and says "Every criterion built so far is covered"; the command succeeds. Then, without committing, change `- [ ] T002` to `- [x] T002` in tasks.md and run it again: it fails with "Not covered: AC-6.2". Undo with `git checkout specs/002-houses-and-members/tasks.md`.

---

## Phase 2: Foundational (database and plumbing)

**Purpose**: the tables, rules, founding functions and photo storage every story needs. No screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration` pass, including the new `002 AC-6.x` tests.

- [x] T002 Add the new house and member fields, invites, setup steps, the allowlist and the `houses` switch row in supabase/migrations/0006_houses_and_members.sql
  - **Blocked by**: T001
  - **Covers**: AC-6.2 (database part: new tables isolated)
  - **Files**: supabase/migrations/0006_houses_and_members.sql, supabase/tests/houses_members.test.sql, src/lib/db/types.ts (regenerated), scripts/seed.ts (+ scripts/seed.test.ts, tests/integration/seed.test.ts), src/lib/release.ts, tests/integration/isolation.test.ts, tests/integration/fixtures.ts (clean-up of the new tables; `memberWithLogin`), supabase/tests/identity.test.sql (spec 001's test: new columns and triggers), README.md (test logins), docs/architecture/data-model.md (identity section, change log), docs/architecture/decisions.md (#55 allowlist in the database, research R1), docs/runbooks/house-creators.md (moved here from T010: the allowlist exists from this task on)
  - **Acceptance criteria**:
    - New columns as defined in [data-model.md](data-model.md): `identity.houses.emoji`, `identity.houses.cover_photo_path`, `identity.members.birth_date`, `identity.members.removed_by`, `identity.members.removed_reason`.
    - New household tables via `enable_household_table`: `identity.invites` (fields per [data-model.md](data-model.md): `invites.token_hash`, `invites.expires_at`, `invites.cancelled_at`/`cancelled_by`, `invites.used_at`/`used_by`) and `identity.setup_steps` (`setup_steps.step`, `setup_steps.member_id`, `setup_steps.finished_at`, unique per house, step and member).
    - `identity.is_admin_of(house)`; restrictive policies on invites (admins only; separate rules for reading, adding and cancelling, because spec 001's convention test counts an "all commands" rule as a delete rule) and setup steps (own `you` row; admins for `members`).
    - Invites: admins choose only the house and token hash (the expiry is always 7 days); cancelling records who cancelled, and a cancelled link stays cancelled (trigger `stamp_invite_cancel`).
    - `platform.house_creators` (`house_creators.email` lower case; no app-role access) and `platform.may_create_house()`.
    - `platform.release_switches` row `houses`, off; `FEATURES` gains `houses` in src/lib/release.ts.
    - Seed: `nohouse@example.com` on the allowlist; new login `notallowed@example.com`, no house, not on it.
  - **Tests**: pgTAP: column and check constraints; invite and setup-step policies per role; `may_create_house` true/false; allowlist unreadable by app roles. Integration "002 AC-6.2 a member of House A can't read House B's invites or setup steps". The convention test passes for both new tables.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. Supabase Studio (local): `platform.house_creators` has one row; the switch `houses` is off.

- [x] T003 Enforce who may change members and houses, and that a house always has an admin, in supabase/migrations/0007_member_rules.sql
  - **Blocked by**: T002
  - **Covers**: AC-3.6 (database part), AC-4.5 (database part), AC-6.1 (database part)
  - **Files**: supabase/migrations/0007_member_rules.sql, supabase/tests/member_rules.test.sql, supabase/tests/identity.test.sql (spec 001's interim rules replaced: refusals now raise errors), tests/integration/admin-race.test.ts
  - **Acceptance criteria**:
    - Triggers `check_member_change`, `stamp_removed`, `keep_an_admin` and `check_house_change` (deleting only, restore comes in T005), exactly per the "Who may change what" table and the Triggers table in [data-model.md](data-model.md) (`identity.members.role`, `identity.members.removed_reason`).
    - Spec 001's `members_update_own_row` policy is dropped and the column grants widened in the same migration; spec 001's tests still pass.
    - Refusals raise the named errors listed in [data-model.md](data-model.md). Column permissions refuse some changes before the trigger runs (a member's login, soft-deleting a member, the time zone, choosing a new member's id), with Postgres' own "permission denied"; rows of another house are invisible, so changing them finds nothing.
  - **Tests**: pgTAP: one test per row of the "Who may change what" table, named "002 AC-6.1 …" for refusals; "002 AC-4.5 an adult can't edit another adult or a kid"; "002 AC-3.6 the last admin can't be demoted or removed". Integration "002 AC-3.6 two admins demoting each other at once leaves one admin" (two connections at once, SC-005).
  - **How to test manually**: `npm run test:db && npm run test:integration`: pass.

- [x] T004 Create houses and accept invites through founding functions in supabase/migrations/0008_founding_functions.sql
  - **Blocked by**: T003
  - **Covers**: AC-1.10 (database part), AC-2.6 (database part), AC-6.3, AC-6.4
  - **Files**: supabase/migrations/0008_founding_functions.sql, supabase/tests/founding.test.sql, docs/architecture/decisions.md (#56 founding functions and the acting member, research R2, R8)
  - **Acceptance criteria**:
    - `identity.create_house`, `identity.invite_preview`, `identity.accept_invite` and the `platform.current_member_id()` fallback, as in [data-model.md](data-model.md) (Functions) and research R2, R5, R8.
    - Every invalid link gets the same empty answer; joining locks the invite; the founding audit entries name the new member.
    - A house's `created_by` and `updated_by` references are checked at commit (deferred), because the house is stamped with its first member, who is added right after it.
  - **Tests**: pgTAP "002 AC-1.10 someone not on the allowlist can't create a house", "002 AC-2.6 a used link can't be used twice", "002 AC-6.3 a newcomer sees nothing of a house except through a valid link", "002 AC-6.4 creating, joining and changing members are in the audit log with who did it"; already-in-a-house refused for both functions.
  - **How to test manually**: `npm run test:db`: passes.

- [x] T005 Delete and restore houses in supabase/migrations/0009_house_deletion.sql
  - **Blocked by**: T004
  - **Covers**: AC-5.2 (database part), AC-5.3 (database part), AC-5.4, AC-5.5 (database part)
  - **Files**: supabase/migrations/0009_house_deletion.sql, supabase/tests/house_deletion.test.sql, docs/runbooks/restore-house.md
  - **Acceptance criteria**:
    - Trigger `remove_members_with_house`; functions `identity.restorable_houses`, `identity.restore_house`, `identity.restore_house_by_owner`, per research R7 and [data-model.md](data-model.md) (`identity.members.removed_reason` = `house_deleted`).
    - The runbook explains, step by step, how the product owner restores a house deleted 30 or more days ago in the Supabase SQL editor, and how to find its id by name.
    - The deleting admin is recorded as the remover of every member and as the actor of the house's deletion in the audit log, even though their own membership ends in the same change (the acting-member setting, research R8).
  - **Tests**: pgTAP "002 AC-5.2 deleting a house removes its members and kills its links", "002 AC-5.3 a former admin restores it within 30 days", "002 AC-5.4 members who joined another house come back as former members", "002 AC-5.5 after 30 days only the owner's function restores it"; two admins restoring at once restore once.
  - **How to test manually**: `npm run test:db`: passes. Read `docs/runbooks/restore-house.md`: you could follow it.

- [x] T006 [P] Store, read and shrink photos in supabase/migrations/0010_photos_bucket.sql and src/lib/photos/
  - **Blocked by**: T002
  - **Covers**: AC-4.4 (storage part), AC-6.2 (photos part)
  - **Files**: supabase/migrations/0010_photos_bucket.sql (also `identity.photo_house`, `may_read_photo`, `may_upload_photo`, which read a path safely for the storage rules), src/lib/photos/paths.ts (+ test; limits and paths, shared with the browser), src/lib/photos/resize.ts (+ test), src/lib/photos/storage.ts (+ test), src/app/photos/[...path]/route.ts (+ test), src/app/photos/google/route.ts (+ test), tests/integration/photos.test.ts, .github/workflows/ci.yml (the db-and-integration job now starts Storage), docs/architecture/architecture.md (Files and Backups, change log), docs/architecture/decisions.md (#57 photos in Storage served through our own address, not in the nightly backup; research R9). No change to supabase/config.toml: the bucket's limits are set by the migration.
  - **Acceptance criteria**:
    - Bucket `photos` and its policies exactly as in [data-model.md](data-model.md) (Storage).
    - `resize.ts` returns WebP (or JPEG where WebP can't be made) at most 512 or 1600 px on the longest side and under 300 KB. A very detailed picture that's still too big at the lowest quality is tried again at ¾ and ½ of that size.
    - `/photos/[...path]` serves a file only to members of its house (otherwise 404), with the private immutable cache header; `/photos/google` serves only the caller's own Google picture, only from `https://*.googleusercontent.com`.
    - Both routes answer 404 in production while `houses` is off. (Tested as unit tests of the routes: production builds have no test sign-in, so an end-to-end test there could only see the sign-in redirect.)
  - **Tests**: integration "002 AC-6.2 a member of House B can't read or upload House A's photos", "002 AC-4.4 the bucket refuses files over 300 KB and other types", only admins store kids' photos, nothing is replaced or deleted; unit: size and type choice in `resize.ts` (with a canvas stand-in), path builders, the Google-host check, both routes (access, switch off).
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T007 [P] Add ColorPicker, PalettePicker, EmojiPicker and Steps to src/ui/components/
  - **Blocked by**: T001
  - **Covers**: none (components for the screens in later tasks)
  - **Files**: src/ui/components/{ColorPicker,PalettePicker,EmojiPicker,Steps}.tsx (tests in src/ui/components/Pickers.test.tsx), src/lib/emoji.ts (+ test; the single-emoji check and the 24 suggestions, shared with the module's checks later), src/ui/index.ts, src/app/dev/ui/ (gallery entries in sections/PickersSection.tsx), messages/he.json, messages/en.json, tests/e2e/gallery.spec.ts (the new components; radio buttons are measured by their label and count as one Tab stop per group), tests/e2e/pickers.spec.ts, docs/architecture/ui-components.md (change log, components table)
  - **Acceptance criteria**:
    - **ColorPicker:** the 12 member colours as a radio group, with accessible names.
    - **PalettePicker:** the 6 palettes, calling back on change so a page can preview.
    - **EmojiPicker:** 24 suggested house emojis plus typing any single emoji (research R12).
    - **Steps:** "step 2 of 3".
    - All are keyboard-operable with 44 × 44 point tap areas, mirror correctly right-to-left, and appear in the gallery in every state.
  - **Tests**: unit per component and for the emoji check; e2e (tests/e2e/pickers.spec.ts) arrow keys between colours, choosing a palette, typing an emoji; the existing gallery e2e and axe checks cover the new entries.
  - **How to test manually**: preview `/dev/ui?lang=he` and `?lang=en&theme=dark`: the four components look right and mirror correctly.

- [x] T008 [P] Add PhotoPicker and ChecklistCard to src/ui/components/
  - **Blocked by**: T006, T007
  - **Covers**: none (components for the screens in later tasks)
  - **Files**: src/ui/components/{PhotoPicker,ChecklistCard}.tsx (tests in src/ui/components/PhotoPicker.test.tsx), src/ui/index.ts, src/app/dev/ui/sections/PhotoPickerSection.tsx, messages/he.json, messages/en.json, tests/e2e/pickers.spec.ts, docs/architecture/ui-components.md
  - **Acceptance criteria**:
    - **PhotoPicker:** shows the current photo or initials, lets you choose a picture (`accept="image/*"`), shrinks it with `resize.ts`, shows the result, and can remove it. It hands the form a file under 300 KB (and `<name>_remove` = "1" when removed), and shows a translated message if the picture can't be read. Each picker is a group named by its label.
    - **ChecklistCard:** a titled list of steps, each a link, that renders nothing when the list is empty.
    - Both are in the gallery.
  - **Tests**: unit per component ("002 AC-1.7 …" for the checklist card); e2e "002 AC-4.4 the photo picker shrinks a big picture on the phone, under 300 KB" (member 512 px, cover 1600 px, read from the form field because the page's security policy doesn't let it fetch its own `blob:` pictures) and a file that isn't a picture.
  - **How to test manually**: on the preview's gallery, pick a large photo from your phone: a preview appears quickly.

**Checkpoint**: database, photos and components ready; nothing visible yet.

---

## Phase 3: User Story 1 — Create a house (P1) 🎯 MVP

**Goal**: an allowlisted newcomer creates a house and lands in it as admin, with a setup checklist.

**Independent test**: quickstart Scenario 1.

- [x] T009 [US1] Add house creation and setup steps to the identity module in src/modules/identity/
  - **Blocked by**: T004, T006
  - **Covers**: AC-1.2, AC-1.9 (module part), AC-1.10 (module part)
  - **Files**: src/modules/identity/{index.ts,errors.ts (+ test),schemas.ts (+ test)}, commands/{createHouse,finishSetupStep,updateMyProfile,setMemberPhoto}.ts, commands/updateMyPreferences.ts (now the language-and-look part of updateMyProfile), queries/{mayCreateHouse,getSetupChecklist,suggestColor,getCurrentMember}.ts, tests/integration/houses.test.ts, tests/integration/identity.test.ts (getCurrentMember's new fields), tests/integration/fixtures.ts (`allowHouseCreation`, `trackHouse`). The commands are tested through the database in the integration test rather than with unit tests of their own.
  - **Acceptance criteria**: the functions listed in [contracts/identity-module.md](contracts/identity-module.md) for these names, with Zod input checks matching `identity.houses.name`, `identity.houses.emoji`, `identity.members.display_name`, `identity.members.color` in [data-model.md](data-model.md); `IdentityError` codes as in the contract; `updateMyPreferences` stays as an alias of `updateMyProfile`.
  - **Tests**: integration "002 AC-1.2 creating a house makes the creator its only member and admin", "002 AC-1.9 a member can't create a second house", "002 AC-1.10 not on the allowlist is refused"; checklist per member and role; `suggestColor` skips used colours.
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T010 [US1] Build the create-or-join screen and the house and "you" steps in src/app/no-house/, src/app/new-house/ and src/app/(app)/setup/you/
  - **Blocked by**: T007, T008, T009
  - **Covers**: AC-1.1, AC-1.3, AC-1.4, AC-1.6, AC-1.9, AC-1.10
  - **Files**: src/app/no-house/page.tsx, src/app/new-house/ (page, form, action), src/app/(app)/setup/you/ (page, form, action), src/app/(app)/setup/next-step.ts (+ test), src/app/(app)/page.tsx (the member's photo in the avatar), src/lib/auth.ts (`getSignInProfile`: the Google name, else the email's start), src/lib/form-errors.ts (+ test), src/lib/photos/form.ts (+ test; what a photo picker sent), src/lib/photos/storage.ts (`fetchOwnGooglePicture`), src/modules/identity/commands/setHouseCover.ts (moved here from T016: the house step stores the cover), messages/he.json, messages/en.json, tests/e2e/create-house.spec.ts, tests/e2e/fixtures.ts (throwaway `newcomer` and `outsider` logins, removed with any house they made), tests/e2e/no-house.spec.ts (spec 001's AC-1.8 test now expects the create-or-join screen), .github/workflows/ci.yml (the e2e job starts Storage). Not built: a production-mode test of the switch-off screens, because production builds have no test sign-in; T018's release check covers it on production itself.
  - **Acceptance criteria**:
    - Routes `/no-house`, `/new-house`, `/setup/you` as in [contracts/routes.md](contracts/routes.md). "Join a house" explains that joining needs a link; its button arrives in T013.
    - The palette preview changes as you pick (research R11).
    - Prefilled Google name and picture; test logins without them get the email's start and initials.
    - Hebrew for people without a house.
  - **Tests**: e2e "002 AC-1.1 a newcomer sees create or join and nothing else", "002 AC-1.3 the house step previews the palette", "002 AC-1.4 the you step is prefilled", "002 AC-1.6 skipping a step saves nothing", "002 AC-1.9 a member opening /new-house goes home", "002 AC-1.10 someone not on the allowlist sees only join", on both phone profiles; production-build test: switch off keeps spec 001's screen.
  - **How to test manually** (preview):
    1. Sign in as `nohouse@example.com`: create or join, in Hebrew.
    2. Create a house with a name, emoji and rose palette (the screen turns rose as you pick).
    3. Skip "you": you're on the home screen.
    4. Sign in as `notallowed@example.com`: only the join explanation.
    5. Undo: `npm run db:reset` locally; on the preview, the test database is reset by the next migrate-test run, or delete the house after T017.

- [x] T011 [US1] Build the members step and the setup checklist in src/app/(app)/setup/members/ and src/app/(app)/page.tsx
  - **Blocked by**: T010
  - **Covers**: AC-1.5, AC-1.7, AC-1.8, AC-3.1 (creating a link), AC-3.4 (adding a kid)
  - **Files**: src/modules/identity/commands/{createInvite,addKid}.ts, src/modules/identity/invite-token.ts (+ test), src/modules/identity/schemas.ts (`addKidSchema`, `birthDateSchema`), src/app/(app)/setup/members/ (page, actions, InviteLink.tsx, KidForm.tsx; T015 reuses the two forms from here), src/app/(app)/page.tsx (checklist card), src/ui/components/Input.tsx (`date` type and `max`), src/ui/icons.tsx (Link2, Share2), src/ui/components/ChecklistCard.tsx (a section named by its title), messages/*.json, tests/e2e/setup-members.spec.ts, tests/e2e/gallery.spec.ts (counts only the gallery's own section headings), tests/integration/invites.test.ts (also the cover photo). Links to Members and House settings on the home screen come with those screens (T015, T016).
  - **Acceptance criteria**:
    - The admin creates any number of links (share sheet or Copy link; the link is shown once) and kids. Done marks the step; Skip doesn't.
    - The checklist card shows the caller's unfinished steps and opens each; it is gone when none is left.
    - Closing the app after the house step leaves the house and the checklist intact.
  - **Tests**: integration "002 AC-3.1 a link is single-use, valid 7 days and stored only as a hash", "002 AC-3.4 an admin adds a kid with no login"; e2e "002 AC-1.5 the members step creates a link and adds a kid", "002 AC-1.7 the checklist lists unfinished steps and disappears when done", "002 AC-1.8 leaving after the house step keeps the house and the checklist".
  - **How to test manually** (preview):
    1. As `nohouse@example.com` with the house from T010, open "members" from the checklist.
    2. Create a link (copy it somewhere) and add a kid with a birth date. Done.
    3. The card now shows only "you"; finish it, and the card is gone.

**Checkpoint**: a newcomer can create and set up a house (MVP).

---

## Phase 4: User Story 2 — Join a house with an invite link (P1)

**Goal**: an invited adult joins in under a minute.

**Independent test**: quickstart Scenario 2.

- [x] T012 [US2] Add invite preview and joining to the identity module
  - **Blocked by**: T011
  - **Covers**: AC-2.3 (module part), AC-2.4 (module part), AC-2.5 (module part), AC-2.6
  - **Files**: src/modules/identity/queries/previewInvite.ts, commands/acceptInvite.ts, schemas.ts (`acceptInviteSchema`), src/modules/identity/index.ts, tests/integration/invites.test.ts; supabase/migrations/0011_join_colour.sql (+ supabase/tests/founding.test.sql): a joiner without a chosen colour gets the lowest one no active member uses, since they can't see the house's members before joining (R12)
  - **Acceptance criteria**: as in [contracts/identity-module.md](contracts/identity-module.md); every invalid case returns null or `invite-invalid`, never a reason.
  - **Tests**: integration "002 AC-2.3 joining makes an adult and uses the link", "002 AC-2.4 expired, cancelled, used, deleted-house and unknown links all look the same", "002 AC-2.5 a member can't join another house", "002 AC-2.6 two people joining with one link: only the first gets in".
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T013 [US2] Build the join screens in src/app/join/
  - **Blocked by**: T012
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-2.7
  - **Files**: src/app/join/page.tsx (paste), PasteLinkForm.tsx, actions.ts, pasted-link.ts (+ test), src/app/join/[token]/ (page, JoinForm, action), src/app/no-house/page.tsx (Join button), src/lib/log.ts (+ test: tokens removed from logged addresses), messages/*.json, tests/e2e/join.spec.ts (two browser contexts), tests/e2e/fixtures.ts (`membershipOf`)
  - **Acceptance criteria**: routes `/join` and `/join/[token]` as in [contracts/routes.md](contracts/routes.md); after joining, the "you" step, then home; the app never logs the token.
  - **Tests**: e2e "002 AC-2.1 a signed-out visitor signs in and returns to the invite", "002 AC-2.2 the invite shows only house name, emoji and inviter", "002 AC-2.3 joining lands in the house as adult", "002 AC-2.4 an invalid link shows one message", "002 AC-2.5 a member opening a link is told one house only", "002 AC-2.7 pasting a link opens the invite".
  - **How to test manually**: quickstart Scenario 2, steps 1–6, on two phones or a phone and a private window.

**Checkpoint**: households of two adults work end to end.

---

## Phase 5: User Story 3 — Admins manage the house's members (P2)

**Goal**: a members screen with invites, kids, roles, removing and leaving.

**Independent test**: quickstart Scenario 3.

- [x] T014 [US3] Add member management to the identity module
  - **Blocked by**: T012
  - **Covers**: AC-3.2 (module part), AC-3.5, AC-3.6, AC-3.7, AC-3.9 (module part), AC-6.1
  - **Files**: src/modules/identity/queries/{listMembers,listPendingInvites,getMemberLabels}.ts, commands/{cancelInvite,updateKid,changeRole,removeMember,leaveHouse}.ts, schemas.ts (`updateKidSchema`, `loginRoleSchema`, `idSchema`), index.ts, tests/integration/members.test.ts (the commands are tested there, against the database, rather than in unit tests: their checks are the database's). No migration: the rules were built in T003 (0007).
  - **Acceptance criteria**: as in [contracts/identity-module.md](contracts/identity-module.md); `identity.members.birth_date` checked per [data-model.md](data-model.md) (kids only, not in the future).
  - **Tests**: integration "002 AC-3.2 cancelling a link stops it", "002 AC-3.5 a role change applies on the next request", "002 AC-3.6 the last admin is kept", "002 AC-3.7 a removed member's records stay and show as former", "002 AC-3.9 the only member with a login can't leave", "002 AC-6.1 an adult is refused every admin action" (each command as admin, adult, another house's member and a newcomer: SC-004).
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T015 [US3] Build the members screens in src/app/(app)/members/ and Leave house on the profile
  - **Blocked by**: T014
  - **Covers**: AC-3.1, AC-3.2, AC-3.3, AC-3.4, AC-3.5, AC-3.6, AC-3.7, AC-3.8, AC-3.9
  - **Files**: src/app/(app)/members/ (list, kids/new, [id]), src/app/(app)/profile/ (Leave house), src/app/(app)/page.tsx (a "Members" link), src/app/(app)/setup/members/{InviteLink,KidForm}.tsx (shared with the members screen), src/ui/components/MemberRow.tsx (+ test, gallery entry), messages/*.json, tests/e2e/members.spec.ts, tests/e2e/fixtures.ts (`houseOfTwo`)
  - **Acceptance criteria**: routes `/members`, `/members/kids/new`, `/members/[id]` as in [contracts/routes.md](contracts/routes.md); remove and leave ask for confirmation; database refusals show translated messages.
  - **Tests**: e2e "002 AC-3.1 an admin shares a link from members", "002 AC-3.2 pending links can be cancelled", "002 AC-3.3 adults see members without admin controls", "002 AC-3.4 an admin adds and edits a kid", "002 AC-3.5 making an adult admin shows admin controls", "002 AC-3.6 the last admin can't step down" (by leaving: nobody changes their own role, data-model.md "Who may change what"), "002 AC-3.7 a removed member leaves the list", "002 AC-3.8 a removed member sees create or join", "002 AC-3.9 leaving the house".
  - **How to test manually**: quickstart Scenario 3.

---

## Phase 6: User Story 4 — House settings and my own profile (P2)

**Goal**: adults change the house; everyone changes their own profile.

**Independent test**: quickstart Scenario 4.

- [x] T016 [US4] Build house settings and the full profile in src/app/(app)/settings/house/ and src/app/(app)/profile/
  - **Blocked by**: T015
  - **Covers**: AC-4.1, AC-4.2, AC-4.3, AC-4.4, AC-4.5
  - **Files**: src/modules/identity/commands/updateHouse.ts and schemas.ts (`updateHouseSchema`; `setHouseCover` already existed from T009), src/app/(app)/settings/house/, src/app/(app)/profile/ (ProfileForm), src/app/(app)/page.tsx (cover photo, emoji, a "House settings" link), src/ui/components/CoverPhoto.tsx (+ test, gallery entry), messages/*.json, tests/e2e/house-settings.spec.ts, tests/e2e/profile.spec.ts (extended), tests/e2e/fixtures.ts (`addKidTo`, `storedPhotoBytes`), tests/e2e/helpers.ts (`bigPicture`, moved from pickers.spec.ts), tests/integration/houses.test.ts
  - **Acceptance criteria**:
    - Routes `/settings/house` (without "Delete house"; that's T017) and `/profile` as in [contracts/routes.md](contracts/routes.md).
    - The home screen shows the cover photo and emoji.
    - With the switch off in production, the profile keeps spec 001's two fields.
  - **Tests**: e2e "002 AC-4.1 house changes show for the other member", "002 AC-4.2 my name, photo and colour show in members", "002 AC-4.3 language and look still work", "002 AC-4.4 an uploaded photo is under 300 KB and shown", "002 AC-4.5 an adult can't open a kid's page"; integration for `updateHouse` per role.
  - **How to test manually**: quickstart Scenario 4.

---

## Phase 7: User Story 5 — Delete a house, and undo it (P3)

**Goal**: admins delete a house with a strong confirmation, and restore it within 30 days.

**Independent test**: quickstart Scenario 5.

- [x] T017 [US5] Build deleting and restoring a house in src/app/(app)/settings/house/ and src/app/no-house/
  - **Blocked by**: T005, T016
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.4, AC-5.5, AC-5.6
  - **Files**: src/modules/identity/commands/{deleteHouse,restoreHouse}.ts, queries/listRestorableHouses.ts (tested in tests/integration/houses.test.ts, against the database), src/app/(app)/settings/house/ (DeleteHouse), src/app/no-house/ (page, RestoreHouse, actions), src/ui/components/Card.tsx (`labelledBy`, so a card section is a named region), messages/*.json, tests/e2e/delete-house.spec.ts, tests/integration/houses.test.ts. No migration: the database side was built in T005 (0009).
  - **Acceptance criteria**: as in spec User Story 5 and [contracts/routes.md](contracts/routes.md); the delete button is disabled until the typed name matches exactly.
  - **Tests**: e2e "002 AC-5.1 delete stays disabled until the name matches", "002 AC-5.2 after deleting, members see create or join", "002 AC-5.3 a former admin restores the house", "002 AC-5.6 adults don't see Delete house"; integration "002 AC-5.4 restoring brings back members without a house", "002 AC-5.5 no restore offered after 30 days".
  - **How to test manually**: quickstart Scenario 5.

---

## Phase 8: Release

- [ ] T018 Release Houses and members: run the quickstart and write the release notes in specs/002-houses-and-members/release-notes.md
  - **Blocked by**: T017
  - **Covers**: none (checks SC-001, SC-002, SC-007 on the real thing)
  - **Files**: specs/002-houses-and-members/release-notes.md, specs/002-houses-and-members/tasks.md
  - **Acceptance criteria**:
    - Claude's checks: `npm run check:ac` reports every criterion covered; CI green on `main`; production with the switch off shows spec 001's screens and 404 for the new addresses.
    - The owner's checks: quickstart Scenarios 1–5 on a phone, in Hebrew and English. SC-001 (house in under 2 minutes) and SC-002 (joined in under 1 minute), timed.
    - The owner adds their address to production's allowlist and turns on `houses`.
  - **Tests**: none new; `check:ac` must pass with every criterion required.
  - **How to test manually**: the release notes' owner section, as in spec 001.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 coverage check | — |
| T002 fields, tables, allowlist | T001 |
| T003 member rules | T002 |
| T004 founding functions | T003 |
| T005 deletion and restore (database) | T004 |
| T006 photos | T002 |
| T007 pickers and steps | T001 |
| T008 photo picker and checklist card | T006, T007 |
| T009 module: creating a house (US1) | T004, T006 |
| T010 create-or-join, house and "you" steps (US1) | T007, T008, T009 |
| T011 members step and checklist (US1) | T010 |
| T012 module: joining (US2) | T011 |
| T013 join screens (US2) | T012 |
| T014 module: managing members (US3) | T012 |
| T015 members screens (US3) | T014 |
| T016 settings and profile (US4) | T015 |
| T017 delete and restore screens (US5) | T005, T016 |
| T018 release | T017 |

- Phase 2 must be merged before any screen.
- The stories follow priority order: US1, US2, US3, US4, US5. US2 and US3 reuse the invite code built in T011, and US5 adds "Delete house" to US4's settings page.
- The repository routine is one task at a time.

## Parallel opportunities

- T006 (photos) and T007 (components) don't touch the database migrations of T003–T005.
- Within US2/US3, T013 (join screens) and T014 (member management in the module) touch different files.

## Implementation strategy

1. **MVP = Phase 1–3**: an allowlisted person can create and set up a house on the preview. Nothing changes in production (switch off).
2. Add US2 (join) so a two-adult household works; then US3, US4, US5 in priority order.
3. Release (T018) only when every criterion is covered and the owner has run the quickstart.

## Notes

- Every new screen calls `requireReleased("houses")` (or branches on `isReleased("houses")` for `/no-house`, `/profile` and `/`), so merging any task is safe for production.
- Spec 001's tests that described interim behaviour (the "not part of a house" screen, the two-field profile) are updated in the task that changes the screen, with their spec 001 ids kept.
- Architecture docs and decision-log entries go in the task that makes the change (listed in each task's Files).
