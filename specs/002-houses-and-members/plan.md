# Implementation Plan: Houses and members

**Branch**: `002-houses-and-members/plan` (planning); each task gets `002-houses-and-members/<task-id>` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-houses-and-members/spec.md` (approved and merged 2026-12-07, PR #58)

## Summary

Let real households use Homi:
- a newcomer on the allowlist creates a house in three short steps;
- anyone joins one with a single-use invite link;
- admins manage members and kids;
- adults change house settings; everyone edits their own profile;
- admins delete a house, and can restore it for 30 days.

**How:** everything is built on spec 001's identity module, transaction helper and data rules:
- The database enforces roles and "always an admin" with a few triggers and restrictive policies.
- Small database functions handle the steps a newcomer can't do as a member yet: creating, joining and restoring.
- Photos go to a private Supabase Storage bucket, made smaller on the phone first.
- The whole feature sits behind a new `houses` release switch.

No new dependency and no new service.

Decisions and their reasons: [research.md](research.md). Tables and rules: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/identity-module.md](contracts/identity-module.md). Manual validation: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase): unchanged from spec 001

**Primary Dependencies**: unchanged. Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr + supabase-js (now also for Storage), next-intl 4, Tailwind 4 + shadcn/ui, Zod 4. No new packages (research R9, R12).

**Storage**: Supabase Postgres (`identity`, `platform`); Supabase Storage, private bucket `photos` (new)

**Testing**: Vitest (unit, integration), pgTAP (`npm run test:db`), Playwright (phone profiles × he/en), axe. Test names for this spec start with `002 AC-x.y` (research R13).

**Target Platform**: phones first (iOS Safari 17+, Android Chrome), installed or in the browser

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-001: an allowlisted newcomer has a house in under 2 minutes.
- SC-002: an invited adult is in the house in under 1 minute.
- Each form saves in under a second on 4G, excluding photo upload.

**Constraints**:
- free tiers: Storage 1 GB, and photos are at most 300 KB each, so about 3,000 photos;
- no secrets or personal data in the repository: the allowlist lives in the database (research R1);
- backward-compatible migrations;
- `main` releasable after every merge.

**Scale/Scope**: 2–3 houses, under 20 people; 12 new or changed screens; 2 new household tables; 6 new UI components

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Every behaviour traces to [houses-and-members.md](../../docs/product/houses-and-members.md) as amended with spec 002. Two refinements are made in this PR and flagged for the owner: the allowlist lives in the database, not the hosting settings (research R1); the house step is never on the setup checklist (research R10). | Pass |
| II. Module boundaries | All new tables are in `identity`; everything goes through `@/modules/identity`. Photos are shared infrastructure in `src/lib/photos` (Storage, not a schema). No other module is touched. | Pass |
| III. Data safety | New tables use `enable_household_table`. Removing, leaving and deleting are soft; nothing is hard-deleted, old photos included. Roles and "always an admin" are enforced in the module and again in the database (R3, R4). The founding steps' audit entries name their member (R8). | Pass |
| IV. Every acceptance criterion tested | All 41 criteria map to automated tests named `002 AC-x.y` and to quickstart steps. `check:ac` learns per-spec names and task-by-task coverage (R13). Isolation tests cover both new tables and the bucket. | Pass |
| V. Simplicity and zero cost | No new package or service. Image resizing is about 40 lines of our own code. Storage stays within the free tier. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | Six new components live in `@/ui`, each in the gallery. All text goes through i18n, start/end layout only, e2e at phone size in both languages. | Pass |
| VII. Reviewable by a human | Build order below in small steps, one task per pull request, each with "How to test". | Pass |
| VIII. Public repository, production-ready | The `houses` release switch; no addresses in the repository (seeded `example.com` logins only); invite tokens stored only as hashes and never logged. Photos are private to the house. CSP unchanged (photos are served from our own address). | Pass, with one gap flagged below |

**Flagged for the owner (not a violation):**
- Photos live in Storage, which spec 001's nightly database backup doesn't copy (research R9).
- **Proposal:** accept this in phase 1, with a decision-log entry. After a restore, a missing photo shows initials.

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/002-houses-and-members/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R14
├── data-model.md        # identity and platform changes, bucket, functions, triggers
├── quickstart.md        # validation scenarios
├── contracts/
│   ├── routes.md
│   └── identity-module.md
├── checklists/requirements.md
└── tasks.md             # next step (/speckit-tasks)
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/
│   ├── 0006_houses_and_members.sql    # columns, invites, setup_steps, house_creators, helpers,
│   │                                  # guard triggers, keep_an_admin, release switch row
│   ├── 0007_founding_functions.sql    # create_house, invite_preview, accept_invite, acting member
│   ├── 0008_house_deletion.sql        # remove_members_with_house, restorable_houses, restore_house(_by_owner)
│   └── 0009_photos_bucket.sql         # bucket + storage policies
└── tests/
    └── houses_members.test.sql        # pgTAP: every rule in data-model.md

scripts/
├── check-ac.ts                        # per-spec names, task-by-task coverage (R13)
└── seed.ts                            # allowlist rows, notallowed@example.com

src/
├── app/
│   ├── no-house/page.tsx              # create / join / restore (switch on)
│   ├── new-house/                     # house step
│   ├── (app)/setup/you/, setup/members/
│   ├── join/page.tsx, join/[token]/
│   ├── (app)/members/, members/kids/new/, members/[id]/
│   ├── (app)/settings/house/
│   ├── (app)/profile/                 # + name, photo, colour, leave
│   ├── (app)/page.tsx                 # + checklist card, links, cover
│   └── photos/[...path]/route.ts, photos/google/route.ts
├── lib/
│   ├── release.ts                     # FEATURES += "houses"
│   └── photos/resize.ts, photos/storage.ts
├── modules/identity/
│   ├── index.ts                       # contract: contracts/identity-module.md
│   ├── commands/, queries/            # one file per function
│   ├── errors.ts                      # IdentityError codes
│   ├── invite-token.ts                # make and hash tokens
│   └── schemas.ts
└── ui/components/
    └── PhotoPicker, ColorPicker, PalettePicker, EmojiPicker, Steps, ChecklistCard

messages/he.json, en.json              # new screens' text

tests/
├── integration/houses.test.ts, members.test.ts, invites.test.ts, isolation.test.ts (+ new tables)
└── e2e/create-house.spec.ts, join.spec.ts, members.spec.ts, house-settings.spec.ts, delete-house.spec.ts

docs/
├── runbooks/house-creators.md         # add or remove an address on the allowlist
├── runbooks/restore-house.md          # restore after 30 days
├── architecture/data-model.md         # identity section, change log
├── architecture/decisions.md          # new entries (allowlist in DB, photos, test names, photos not backed up)
└── product/houses-and-members.md      # allowlist location (this PR)
```

**Structure Decision**: unchanged from spec 001. A single Next.js app; this spec grows the `identity` module and adds shared photo helpers in `src/lib/photos`.

## Build order (input for `/speckit-tasks`)

Each step becomes one or more small pull requests. Everything is behind the `houses` switch from the first step that adds a screen.

1. **Coverage check per spec** (R13): per-spec test names and task-by-task coverage in `check:ac`, with tests; decision-log entry. First, because every later task names its tests `002 AC-…`.
2. **Database: members, roles, admins** (R3, R4, R6): migration 0006, regenerated types, pgTAP for every role rule, seed changes. Covers AC-6.1 at the database level, AC-3.6's simultaneous case.
3. **Database: founding** (R2, R5, R8): migration 0007, pgTAP for the allowlist, joining, the race and audit actors (AC-6.4).
4. **Database: deletion and restore** (R7): migration 0008, pgTAP; `restore-house.md` runbook.
5. **Photos plumbing** (R9): migration 0009, `src/lib/photos`, `/photos` routes, storage isolation tests (AC-4.4, AC-6.2).
6. **Identity module** (contract): every command and query with integration tests per role and house (SC-003, SC-004).
7. **UI components**: PhotoPicker (uses resize), ColorPicker, PalettePicker, EmojiPicker, Steps, ChecklistCard, each in the gallery with tests.
8. **Create a house** (US1): `/no-house` choices, `/new-house`, `/setup/you`, `/setup/members` (its invite and add-a-kid forms are built here and reused by step 9), checklist card; `houses` switch row and `FEATURES`; `house-creators.md` runbook.
9. **Members screen** (US3): `/members`, invites, kids, roles, remove, leave.
10. **Join** (US2): `/join`, `/join/[token]`.
11. **Settings and profile** (US4).
12. **Delete and restore** (US5).
13. **Release**: the owner runs the quickstart on a phone, adds their address to production's allowlist, turns on `houses`; release notes like spec 001's.

Steps 2–5 are database and plumbing with no screens, so they're safe in production without the switch. Steps 7–12 are user stories in priority order, each testable on its own on the preview.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including: the allowlist in the database (R1), photos not in the backup (R9), the checklist note (R10). | This PR |
| Every PR | Run its "How to test" on the preview and tick the boxes. | PR template |
| Step 8 onward | Review the Hebrew text of each new screen on the preview. | — |
| Step 13 | Add your email (and anyone else who should create a house) to production's allowlist. | `docs/runbooks/house-creators.md` |
| Step 13 | Run the quickstart on a phone; turn on `houses`. | quickstart.md, release-switches runbook |

## Risks

| Risk | Mitigation |
| --- | --- |
| A role rule missed in the trigger lets an adult do an admin's job | One pgTAP test per row of the "who may change what" table, plus integration tests per command and role (SC-004). |
| Simultaneous admin changes leave a house without an admin | House-row lock in `keep_an_admin`; a test that runs two connections at once (R4). |
| Safari can't make WebP, or a HEIC photo doesn't decode | Fall back to JPEG; iPhones hand the page a JPEG when the input asks for images. The e2e test on the iPhone profile uploads a photo. |
| Photos lost on a database restore | Accepted for phase 1 if the owner agrees (R9); initials show instead. |
| A migration with triggers breaks spec 001's seed or tests | The seed and `members_update_own_row` replacement ship in the same migration task; `npm run check` and CI's database job run spec 001's tests too. |
| Invite links leak through shared screenshots or forwarding | Single-use, 7 days, cancellable; the admin sees who joined and can remove them. |

## Complexity Tracking

No constitution violations. Nothing to justify.
