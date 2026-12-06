---
description: "Tasks for spec 001 — Foundation"
---

# Tasks: Foundation

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/environment.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV, 1.2.0). Every acceptance criterion (AC-x.y) appears in the name of at least one automated test, plus a manual step. One criterion is a **manual-only exception**: AC-6.4 (receiving GitHub's failure email), because it depends on GitHub's email delivery; T036 states this and adds the closest automated check. The coverage script (T038) lists it.

**Organization**: One task = one pull request on branch `001-foundation/<task-id>` (for example `001-foundation/T007`). The phase order follows the plan's build order. US5 (data rules) comes before US1 because sign-in needs the member tables; US7 (security) comes before US3 and US4 because it's P1.

**How to read a task**: the checklist line says what and where; the indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run on the preview link before ticking the pull request's checklist.

---

## Phase 1: Setup

**Purpose**: An empty app that starts, refuses to run without its settings, and is checked by CI on every pull request.

- [x] T001 Write the one-time accounts and repository setup guide in docs/runbooks/accounts-setup.md
  - **Blocked by**: none
  - **Covers**: prepares AC-2.2, AC-2.4, AC-7.9 (executed by the owner before T023)
  - **Files**: docs/runbooks/accounts-setup.md
  - **Acceptance criteria**:
    - Given the guide, when the owner follows it, then they end with: a public GitHub repository with secret scanning, push protection, Dependabot alerts and the `main` rules (pull requests only, required checks, no force-push, conversations resolved); a Vercel project linked to it with Standard Protection + Vercel Authentication; Supabase projects `homi-test` and `homi-prod` (email sign-in on in test, off in production); a Google Cloud OAuth client for sign-in; an age key pair with the private key in their password manager; a Drive folder and rclone token with `drive.file` scope on an "In production" consent screen; every value placed where [contracts/environment.md](contracts/environment.md) says.
    - Given the repository, then the guide covers setting the repository-local git email to the owner's GitHub noreply address (not global).
    - The guide contains no actual values, only where each value goes.
  - **Tests**: none (documentation). `check:secrets` runs on it once T004 exists.
  - **How to test manually**:
    1. Read the guide end to end; every step names the exact screen and setting.
    2. Confirm it never asks you to paste a secret into the repository or a chat.

- [x] T002 Create the Next.js skeleton with validated settings in package.json, src/lib/env.ts and .env.example
  - **Blocked by**: none
  - **Covers**: AC-7.2
  - **Files**: package.json, package-lock.json, tsconfig.json (strict), next.config.ts, .prettierrc, eslint.config.mjs (base rules), src/app/layout.tsx, src/app/page.tsx (temporary "Homi"), src/app/api/health/route.ts, src/lib/env.ts, src/lib/env.test.ts, .env.example, vitest.config.ts
  - **Acceptance criteria**:
    - Given no `.env.local`, when the app starts, then it stops with a message naming every missing setting from [contracts/environment.md](contracts/environment.md) (AC-7.2).
    - Given `HOMI_ENV=production` and `TEST_USER_PASSWORD` set, when the app starts, then it refuses to start.
    - Given valid settings, when `GET /api/health` is called, then it returns `200 {"status":"ok"}`.
    - `.env.example` lists names only, with empty values.
  - **Tests**: unit `env.test.ts` ("AC-7.2 refuses to start without required settings", production-with-test-password case); unit test for the health route.
  - **How to test manually**:
    1. `npm install`, then `npm run dev` with no `.env.local`: see the list of missing settings.
    2. Copy `.env.example` to `.env.local`, fill dummy values, run again: the page shows "Homi"; `/api/health` returns ok.
    3. `git status` doesn't show `.env.local`.

- [x] T003 Add the CI pipeline and the manual-test checklist gate in .github/workflows/ci.yml and .github/workflows/pr-checklist.yml
  - **Blocked by**: T002
  - **Covers**: AC-2.1 (lint, types, unit, build jobs)
  - **Files**: .github/workflows/ci.yml, .github/workflows/pr-checklist.yml, scripts/check-pr-checklist.ts, scripts/check-pr-checklist.test.ts, package.json scripts (`lint`, `typecheck`, `test:unit`, `check`)
  - **Acceptance criteria**:
    - Given a pull request, when it opens or updates, then separate checks run for lint, typecheck, unit tests and build.
    - Given a pull request whose "How to test" section has an unticked box, then the "Manual test checklist" check fails; when every box is ticked and the description saved, it re-runs and passes.
    - `npm run check` runs the same steps locally.
  - **Tests**: unit tests for `check-pr-checklist.ts` ("AC-2.1 checklist gate fails with unticked boxes", passes when all ticked, fails when the section is missing).
  - **How to test manually**:
    1. Open this pull request: four checks plus "Manual test checklist" appear.
    2. Leave a box unticked: the checklist check fails. Tick all: it passes.

- [x] T004 [P] Add secret scanning, dependency audit and Dependabot in .gitleaks.toml, .github/dependabot.yml and ci.yml
  - **Blocked by**: T003
  - **Covers**: AC-7.1, AC-7.3, AC-7.2 (no credentials in the repository), FR-050
  - **Files**: .gitleaks.toml, .github/dependabot.yml, .github/workflows/ci.yml (jobs `secrets`, `audit`, `privileged-key-usage`), package.json (`check:secrets`, `check:audit`, `check:privileged-key`, `test:security`), .npmrc (`min-release-age=14`), scripts/check-secrets.ts (+ test; gitleaks optional locally, required in CI), scripts/check-privileged-key.ts, scripts/check-privileged-key.test.ts, docs/runbooks/leaked-secret.md, tests/security/secret-scan.test.ts and tests/security/dependency-audit.test.ts (fake keys and the vulnerable project are generated in a temporary folder at test time, so nothing key-shaped or vulnerable is committed), vitest.security.config.ts
  - **Acceptance criteria**:
    - Given a change containing a key-shaped string, when CI runs, then `secrets` fails naming file and line, with the value redacted (AC-7.1). The job scans the full history.
    - Given a dependency with a known high-severity advisory, then `audit` fails (AC-7.3).
    - Dependabot opens weekly update pull requests for npm and GitHub Actions. *(Changed 2026-12-06, decision #52: security fixes only; routine update pull requests are off.)*
    - `leaked-secret.md` explains: rotate at the provider the same day; history removal alone is not enough.
    - Given any reference to `SUPABASE_SERVICE_ROLE_KEY` outside `src/lib/jobs/`, `src/lib/db/transaction.ts` (`withSystemTransaction`, used only by jobs) and `scripts/`, or any browser-visible (`NEXT_PUBLIC_`) variable holding it, then `privileged-key-usage` fails naming the file (FR-050).
  - **Tests**: integration test "AC-7.1 secret scan fails and redacts", which writes a fake key to a temp dir, runs gitleaks and asserts failure with no value in the output; "AC-7.2 repository contains no credentials" runs gitleaks on the whole repository and expects a clean result; unit "FR-050 privileged key used only by jobs and scripts" (allowed and forbidden fixture paths); integration "AC-7.3 audit fails on a high-severity advisory" (runs the audit step against a fixture lockfile pinning a package version with a known high-severity advisory).
  - **How to test manually**:
    1. On a scratch branch, add `const k = "AKIA..."`-style text and push: `secrets` fails, the value isn't shown. Delete the branch.
    2. Check the repository's Dependabot tab shows the configuration.

- [x] T005 [P] Enforce module boundaries with dependency-cruiser in .dependency-cruiser.cjs
  - **Blocked by**: T003
  - **Covers**: AC-2.5, AC-2.1 (boundaries job)
  - **Files**: .dependency-cruiser.cjs, .github/workflows/ci.yml (job `boundaries`), package.json (`check:boundaries`), src/modules/README.md, tests/boundaries/fixtures/ (a violating example outside `src/`), tests/boundaries/boundaries.test.ts
  - **Acceptance criteria**:
    - Given code importing `src/modules/x/<internal file>` from outside module `x`, when checks run, then `boundaries` fails naming the file (AC-2.5).
    - Imports of `src/modules/x/index.ts` pass; `src/ui` importing a module fails; circular module dependencies fail.
  - **Tests**: "AC-2.5 boundary check names the offending file" runs dependency-cruiser on the fixture and asserts the violation and file name.
  - **How to test manually**:
    1. Run `npm run check:boundaries`: passes.
    2. Read `src/modules/README.md`: the rule is explained in two sentences.

- [x] T006 [P] Add lint rules for logical directions and translated text in eslint.config.mjs
  - **Blocked by**: T003
  - **Covers**: FR-009, FR-010 (supports AC-1.3, AC-3.2)
  - **Files**: eslint.config.mjs, eslint-rules/index.js, eslint-rules/no-physical-direction.js, eslint-rules/no-literal-jsx-text.js, eslint-rules/setup-rule-tester.js, eslint-rules/*.test.js, vitest.config.ts
  - **Acceptance criteria**:
    - Given a component using `ml-2`, `left-0`, `text-right` (and similar) outside `src/ui/primitives`, then lint fails.
    - Given JSX with literal text (other than punctuation or numbers), then lint fails.
  - **Tests**: ESLint RuleTester cases for both rules (valid and invalid).
  - **How to test manually**: `npm run lint` passes; adding `<p>Hello</p>` to a page makes it fail.

**Checkpoint**: every pull request from here on is checked automatically.

---

## Phase 2: Foundational (blocks every user story)

- [x] T007 Set up local Supabase and the database layer (Kysely, user-scoped transactions) in supabase/config.toml and src/lib/db/
  - **Blocked by**: T002
  - **Covers**: groundwork for AC-5.x and AC-2.6 (research R2)
  - **Files**: supabase/config.toml, supabase/.gitignore (both from `supabase init`), src/lib/db/client.ts (postgres pool, `prepare: false`, max 3), src/lib/db/transaction.ts (`withUserTransaction(user, fn)`, `withSystemTransaction(fn)`), src/lib/db/types.ts (generated), scripts/db-types.ts, scripts/local-supabase.ts (reads the local database address from `supabase status`, + test), package.json (`db:start`, `db:stop`, `db:types`, `test:integration`; Supabase CLI as a dev dependency, decision #30), tests/integration/setup.ts, tests/integration/transaction.test.ts, vitest.integration.config.ts, eslint.config.mjs (skips the generated types file), tsconfig.json (`allowImportingTsExtensions`, so scripts Node runs directly can import each other)
  - **Acceptance criteria**:
    - Given `npm run db:start`, then local Supabase runs in Docker.
    - Given `withUserTransaction`, when a function throws after two writes, then neither write persists (atomicity).
    - Given `withUserTransaction(user)`, then queries run as role `authenticated` with that user's claims (`auth.uid()` returns the user); settings don't leak to the next transaction on the same pooled connection.
  - **Tests**: integration "rolls back all writes on error", "applies the user's identity only inside the transaction".
  - **How to test manually**: `npm run db:start`, then `npm run test:integration`: passes.

- [x] T008 [P] Set up Playwright and the end-to-end CI job in playwright.config.ts and ci.yml
  - **Blocked by**: T003, T007
  - **Covers**: AC-2.1 (e2e and integration jobs), FR-032
  - **Files**: playwright.config.ts (projects: phone-ios × he/en, phone-android × he/en; app on its own port 3100, never reusing a running server), tests/e2e/smoke.spec.ts, .github/workflows/ci.yml (jobs `db-and-integration`, `e2e`: start local Supabase in the runner, build, run), package.json (`test:e2e`, `test:db`, Playwright 1.65.1), scripts/ci-app-settings.ts (gives the app its settings from the runner's local Supabase, values masked), scripts/local-supabase.ts (+ test; status parsing shared with T007, `localAppSettings`), supabase/tests/database_ready.test.sql (first pgTAP test: the roles and `auth.uid()` the transaction layer relies on)
  - **Acceptance criteria**:
    - Given a pull request, then separate `db-and-integration` and `e2e` checks run against local Supabase inside CI.
    - End-to-end tests run in 4 projects: two phone sizes × Hebrew and English.
  - **Tests**: e2e smoke "AC-2.1 e2e runs at phone size in he and en" (loads `/api/health`).
  - **How to test manually**: on this pull request, the two new checks appear and pass.

- [x] T009 [P] Set up languages, direction and formatting in src/i18n/, messages/ and src/lib/format.ts
  - **Blocked by**: T002, T006
  - **Covers**: AC-1.3 (pre-sign-in part), AC-7.7 (friendly error pages), FR-011
  - **Files**: src/i18n/request.ts, src/i18n/locale.ts (Accept-Language → he/en, fallback he; + test), src/i18n/global.d.ts (typed message keys), src/i18n/messages.test.ts, messages/he.json, messages/en.json, next.config.ts (next-intl plugin), package.json (next-intl 4.15.1), src/app/layout.tsx (`lang`, `dir`), src/app/page.tsx (translated tagline), src/app/error.tsx, src/app/global-error.tsx, src/app/not-found.tsx, src/app/dev/error/page.tsx (fails on purpose outside production; added to [contracts/routes.md](contracts/routes.md)), src/lib/format.ts, src/lib/format.test.ts, tests/e2e/i18n.spec.ts
  - **Acceptance criteria**:
    - Given a browser preferring English, then `<html lang="en" dir="ltr">`; any other or none, then `lang="he" dir="rtl"`.
    - Given `125000` agorot, then formatting gives "₪1,250.00" in both languages; given a UTC time, it shows day/month/year with slashes ("02/03/2026") in the house time zone (decision #31).
    - Given an unexpected error, then a translated friendly message is shown with no technical detail.
  - **Tests**: unit `format.test.ts` (money from agorot, dates across midnight in Asia/Jerusalem, mixed-direction strings); unit `locale.test.ts`; unit `messages.test.ts` (Hebrew and English have the same keys); e2e "AC-1.3 page language and direction follow the browser's language before sign-in", "AC-7.7 error page is friendly and translated", "AC-7.7 page-not-found is friendly and translated".
  - **How to test manually**: set the browser language to English and open the app: left-to-right English; switch back to Hebrew: right-to-left.

- [x] T010 [P] Add design tokens, 6 accent palettes, 12 member colours and theme application in src/ui/tokens.css
  - **Blocked by**: T002
  - **Covers**: FR-014, FR-015, FR-016 (supports AC-3.3, AC-3.4, AC-1.9)
  - **Files**: src/ui/tokens.css (colours as `light-dark()`), src/ui/palettes.ts (ids: teal, indigo, rose, amber, emerald, slate — matching `identity.houses.accent_palette` in [data-model.md](data-model.md)), src/ui/member-colors.ts (1–12, matching `identity.members.color` in [data-model.md](data-model.md)), src/ui/theme.ts (server-side `<html>` class for system/light/dark, plus `data-palette`; + test), src/ui/contrast.test.ts (reads tokens.css), src/ui/fonts.ts (Noto Sans Hebrew + Noto Sans via next/font), src/ui/index.ts, Tailwind setup (tailwindcss and @tailwindcss/postcss 4.3.5, postcss.config.mjs, src/app/globals.css: token classes, built-in colours off, `dark:` variant), src/app/layout.tsx, src/app/page.tsx (temporary page uses the tokens), tests/e2e/theme.spec.ts
  - **Acceptance criteria**:
    - Every palette × theme pair and every member colour × theme pair meets WCAG AA contrast (4.5:1) for its text.
    - Theme "system" follows `prefers-color-scheme` without reload; "light" and "dark" force it.
  - **Tests**: unit "palettes and member colours meet AA contrast in light and dark"; unit for `theme.ts`; e2e "FR-012 theme system follows the device without reload; light and dark force it", "FR-015 the accent palette on <html> changes the accent colour".
  - **How to test manually**: open the temporary page in light and dark OS modes; the background follows. Review the proposed palette colours listed in the pull request description.

- [x] T011 Add the first components — Text, Button, IconButton — on shadcn/ui with RTL in src/ui/
  - **Blocked by**: T006, T009, T010
  - **Covers**: AC-3.6 (for these components), AC-3.2 (directional icon flip)
  - **Files**: components.json (`rtl: true`, radix-nova), src/ui/primitives/button.tsx (generated, then adapted to our tokens and 44px sizes), src/ui/lib/utils.ts (`cn`, tailwind-merge told about our type scale; + test), src/ui/icons.tsx (curated Lucide icons; directional ones mirror in RTL), src/ui/components/Text.tsx, Button.tsx, IconButton.tsx, their `*.test.tsx` (rendered to HTML with react-dom/server), src/ui/index.ts, src/ui/direction.tsx (DirectionProvider), src/app/layout.tsx, src/app/page.tsx and messages/*.json (temporary demo buttons), tests/e2e/components.spec.ts, package.json (radix-ui 1.8.1, class-variance-authority 0.7.1, clsx 2.1.1, tailwind-merge 3.7.0, lucide-react 1.74.0)
  - **Acceptance criteria**: props exactly as in [contracts/ui-components.md](contracts/ui-components.md); `IconButton` requires `label`; directional icons flip in RTL; tap area ≥ 44×44.
  - **Tests**: component tests (render each variant; IconButton without label fails type-check via `@ts-expect-error`; accessible name present); e2e "AC-3.2 directional icons point the reading way", "AC-3.6 every button is reachable, named and at least 44 × 44".
  - **How to test manually**: the temporary page shows a Button of each variant in Hebrew and English; the arrow icon points the right way in both.

- [x] T012 Add Input, Avatar, Card and Chip in src/ui/components/
  - **Blocked by**: T011
  - **Covers**: AC-3.7, AC-3.6 (for these components)
  - **Files**: src/ui/primitives/input.tsx, avatar.tsx, card.tsx, badge.tsx (generated, then adapted to our tokens), src/ui/initials.ts (+ test), src/ui/components/Input.tsx, Avatar.tsx (incl. AvatarStack), Card.tsx, Chip.tsx, their tests, src/ui/index.ts, src/app/page.tsx and messages/*.json (temporary demo), tests/e2e/components.spec.ts
  - **Acceptance criteria**: props as in the contract; Avatar without photo shows initials on the member colour (AC-3.7); Hebrew and English initials work; Chip supports member colours 1–12.
  - **Tests**: "AC-3.7 avatar shows initials on member colour"; label/error association test for Input; Chip and Card tests (member colours, selected accent, named remove button, pressable card); e2e "AC-3.7 avatars show initials on the member colour, in Hebrew and English", "AC-3.6 the input is named by its label and described by its hint".
  - **How to test manually**: the temporary page shows an avatar with Hebrew initials and one with English initials, each on a different colour.

**Checkpoint**: local database, transactions, languages, theme and core components ready.

---

## Phase 3: User Story 5 — Data isolated, never lost, traceable (P1)

**Goal**: Every household table gets isolation, soft delete and audit from one function call, and a test fails if it doesn't.

**Independent test**: `npm run test:db && npm run test:integration` with two seeded houses proves isolation, soft delete, restore and audit.

- [x] T013 [US5] Create the platform schema (audit log, release switches, job runs, triggers, enable_household_table) in supabase/migrations/0001_platform.sql
  - **Blocked by**: T007
  - **Covers**: AC-5.2, AC-5.3
  - **Files**: supabase/migrations/0001_platform.sql (also `platform.house_is_deleted(house)` and `platform.row_house_id(...)` helpers; truncate blocked like delete), supabase/tests/platform_triggers.test.sql (uses a throwaway fixture table created inside the test transaction, and swaps the member lookups for test versions inside that transaction because the identity tables come in T014)
  - **Acceptance criteria**:
    - Tables per [data-model.md](data-model.md): `platform.audit_log` (all fields, including `platform.audit_log.action`; append-only), `platform.release_switches` (including `platform.release_switches.enabled_in_production`; no app-role writes), `platform.job_runs` (including `platform.job_runs.last_status`; service role only).
    - `enable_household_table(t)` enables RLS, adds select/insert/update policies via `is_member_of(house_id)`, adds no delete policy, revokes delete, attaches the three triggers.
    - Client-supplied `created_by`/`updated_by` values are ignored; `DELETE` raises an error; setting/clearing `deleted_at` logs `soft_delete`/`restore` with before/after values (`platform.audit_log.action` per [data-model.md](data-model.md)).
    - Restoring a row (clearing `deleted_at`) is refused while its house is soft-deleted (spec edge case "restoring a record whose house was soft-deleted").
  - **Tests**: pgTAP "AC-5.2 delete is blocked and soft delete keeps the row", "AC-5.3 audit entry records action, before/after, actor, time", "restore is refused while the house is deleted".
  - **How to test manually**: `npm run test:db`: passes.

- [x] T014 [US5] Create the minimal identity tables in supabase/migrations/0002_identity.sql
  - **Blocked by**: T013
  - **Covers**: AC-5.1 (schema part)
  - **Files**: supabase/migrations/0002_identity.sql, supabase/tests/identity.test.sql, src/lib/db/types.ts (regenerated)
  - **Acceptance criteria**:
    - `identity.houses` with fields as defined in [data-model.md](data-model.md): `identity.houses.name`, `identity.houses.time_zone`, `identity.houses.accent_palette`.
    - `identity.members` with fields as defined in [data-model.md](data-model.md): `identity.members.user_id`, `identity.members.display_name`, `identity.members.photo_path`, `identity.members.color`, `identity.members.role`, `identity.members.language`, `identity.members.theme`, `identity.members.removed_at`; plus the one-active-house-per-login unique index and the kid-has-no-login check listed under its Constraints.
    - Both tables set up with `enable_household_table` (houses with its `id` exception); an extra policy lets a member update only their own `language` and `theme` (built as a restrictive policy "own row only" plus column permissions on `language` and `theme`; the app role can't insert houses or members or change houses in this spec).
  - **Tests**: pgTAP: length and enum constraints; second active membership for one login rejected; kid with login rejected; member can't update another member or their own role; the real `current_member_id`/`is_member_of` lookups from a login's token.
  - **How to test manually**: `npm run test:db`: passes.

- [x] T015 [US5] Add the household-table convention test in supabase/tests/conventions.test.sql
  - **Blocked by**: T014
  - **Covers**: AC-5.4, FR-027
  - **Files**: supabase/tests/conventions.test.sql
  - **Acceptance criteria**: for every table in schemas identity, tasks, finance, shopping, documents, notifications: fails if `house_id` (except houses), audit columns, soft-delete columns, RLS, policies or the three triggers are missing; fails on any `numeric`/`real`/`double precision` column; fails on a `*_agorot` column that isn't `bigint`. (Also fails on a delete policy, delete permission for the app role, or a missing truncate block. The failure lists "<table>: <problem>" lines.)
  - **Tests**: pgTAP "AC-5.4 every household table follows the conventions"; plus a self-test that creates a non-compliant table in a rolled-back transaction and asserts the check reports it.
  - **How to test manually**: follow quickstart Scenario 2 (add a bad migration, see the failure naming the table, remove it).

- [x] T016 [US5] Add the seed and local setup scripts in scripts/seed.ts and scripts/setup-local.ts
  - **Blocked by**: T014
  - **Covers**: AC-2.6, FR-034, FR-035
  - **Files**: scripts/seed.ts, scripts/setup-local.ts, scripts/seed.test.ts, scripts/setup-local.test.ts, tests/integration/seed.test.ts, tests/integration/setup.ts (also hands the tests local Supabase's API address and keys), .github/workflows/ci.yml (`db-and-integration` now also starts sign-in, the API gateway and REST), package.json (`setup:local`, `db:reset`, `seed`), README.md (local setup section: names and roles only)
  - **Acceptance criteria**:
    - Seeds exactly the houses, members and logins in [data-model.md](data-model.md) "Seed data", with passwords from `TEST_USER_PASSWORD`.
    - `seed.ts` refuses to run when `HOMI_ENV=production`.
    - `setup:local` starts Supabase, writes `.env.local` (local keys, generated `TEST_USER_PASSWORD` and `JOB_SECRET`), applies migrations and seeds; `db:reset` restores the seed state.
  - **Tests**: unit "FR-035 seed refuses in production"; integration "AC-2.6 local setup seeds the documented users", "AC-2.6 every seeded login signs in with the test password". The integration test uses the password in `.env.local` when there is one, so running tests doesn't change your local password.
  - **How to test manually**: on a fresh clone, follow the README: the app runs; `npm run db:reset` works; the README shows no password.

- [x] T017 [US5] Create the identity module and the isolation, soft-delete and audit integration tests in src/modules/identity/ and tests/integration/
  - **Blocked by**: T016
  - **Covers**: AC-5.1, AC-5.2, AC-5.3
  - **Files**: src/modules/identity/index.ts, queries/getCurrentMember.ts, commands/updateMyPreferences.ts, schemas.ts (Zod for `identity.members.language` and `identity.members.theme` as defined in [data-model.md](data-model.md)), src/lib/db/soft-delete.ts (shared `softDelete`/`restore`/`notDeleted` helpers), tests/integration/isolation.test.ts, tests/integration/soft-delete.test.ts, tests/integration/audit.test.ts
  - **Acceptance criteria**:
    - A house A member gets nothing from house B through Kysely user transactions and through the Supabase REST API with their own token, for read, update, soft delete and restore (AC-5.1). (Household schemas aren't exposed through the REST API, decision #34, so the REST part proves that surface is closed; the Kysely part proves the database's own rules, as the same role REST would use.)
    - Soft delete hides from default queries and restore brings the row back intact (AC-5.2); each action writes an audit entry (AC-5.3).
  - **Tests**: "AC-5.1 house A cannot read or change house B (Kysely and REST)", "AC-5.2 soft delete and restore", "AC-5.3 audit trail for each action"; identity module tests (`tests/integration/identity.test.ts`) and `schemas.test.ts`. Shared fixtures in `tests/integration/fixtures.ts` make each file's own houses and logins and remove them afterwards.
  - **How to test manually**: `npm run test:integration`: passes; read the test names to see what's proven.

**Checkpoint**: data rules enforced and proven; seeded houses exist.

---

## Phase 4: User Story 1 — Sign in and see the app in my language (P1) 🎯 MVP

**Goal**: Sign in, see Hebrew right-to-left or English, switch language and theme, sign out.

**Independent test**: quickstart Scenario 1.

- [x] T018 [US1] Add Supabase auth clients, session helpers and request-proxy redirects in src/lib/supabase/, src/lib/auth.ts and src/proxy.ts
  - **Blocked by**: T009, T017
  - **Covers**: AC-1.1
  - **Files**: src/lib/supabase/server.ts, src/lib/supabase/browser.ts, src/lib/auth.ts (`getSession`, `requireUser`, `requireMember`, `userForAction`), src/lib/safe-next.ts (+ test), src/lib/use-unsaved-changes.ts (+ test of its link rule), src/lib/request-path.ts, src/proxy.ts, package.json (@supabase/ssr 0.12.7, @supabase/supabase-js 2.119.0), tests/e2e/auth.spec.ts. The temporary component demo moved from `/` to `/dev/ui` (local and test only), so it stays reachable signed out; `/` is now members-only until T021.
  - **Acceptance criteria**: signed-out requests to protected routes go to `/sign-in?next=<path>`; `next` accepts same-site paths only (no `//evil.com`, no absolute URLs); signed-in pages send `Cache-Control: no-store`. When a session expires, the next server action redirects to sign-in with `next` set; any form using `useUnsavedChanges` warns before navigating away with unsaved input (spec edge case "expired session").
  - **Tests**: unit "AC-1.1 safe-next rejects off-site targets"; e2e "AC-1.1 protected page redirects to sign-in". The "…and back" half and "expired session returns to the same page after sign-in and warns about unsaved input" need the sign-in screen, so they're in T019.
  - **How to test manually**: signed out, open `/profile` on the preview: you land on sign-in with `next=/profile`.

- [x] T019 [US1] Build the sign-in screen and Google callback in src/app/(auth)/sign-in/ and src/app/auth/callback/
  - **Blocked by**: T012, T018
  - **Covers**: AC-1.2 (sign-in part), AC-1.6, AC-1.7, FR-006
  - **Files**: src/app/(auth)/sign-in/page.tsx, src/app/(auth)/sign-in/actions.ts, src/app/(auth)/sign-in/PasswordForm.tsx, src/app/auth/callback/route.ts, messages/*.json, tests/e2e/sign-in.spec.ts, tests/e2e/helpers.ts, tests/e2e/production/sign-in.spec.ts; for the moved T018 tests: src/app/dev/session-expiry/ (a form for checking the expired-session flow, local and test only); for the production check: playwright.config.ts (a second, production-mode build on port 3101), next.config.ts (`HOMI_DIST_DIR`); for seeded logins in CI: scripts/ci-app-settings.ts (generated `TEST_USER_PASSWORD`), .github/workflows/ci.yml (`npm run seed` before the e2e tests)
  - **Acceptance criteria**: "Continue with Google" always shown where configured (always in production; elsewhere when the Supabase project's public settings say Google is on); email + password form only when `HOMI_ENV` ≠ production; wrong credentials show one generic translated message; success redirects to `next` or `/`.
  - **Tests**: e2e "AC-1.7 test sign-in works outside production", "AC-1.6 production shows only Google" (production-mode build), "FR-006 error doesn't reveal account existence"; moved here from T018: "AC-1.1 protected page redirects to sign-in and back", "expired session returns to the same page after sign-in and warns about unsaved input".
  - **How to test manually**: on the preview, sign in as `adult.a@example.com` with the test password from your password manager; try a wrong password and a non-existent email: same message.

- [x] T020 [US1] Add sign-out and the "not part of a house yet" screen in src/app/sign-out/ and src/app/no-house/
  - **Blocked by**: T019
  - **Covers**: AC-1.5, AC-1.8
  - **Files**: src/app/sign-out/route.ts, src/app/no-house/page.tsx, src/app/SignOutButton.tsx, messages/*.json, tests/e2e/sign-out.spec.ts, tests/e2e/no-house.spec.ts, tests/integration/identity.test.ts (removed and deleted members count as no house). No-house users are routed by `requireMember()` (src/lib/auth.ts) on every members-only page rather than in src/proxy.ts, so the proxy doesn't query the database on every request; T021's `(app)` layout calls it once for all of them.
  - **Acceptance criteria**: sign-out ends the session and Back doesn't show signed-in pages; a login with no active member (including a removed or deleted member) reaches only `/no-house`.
  - **Tests**: e2e "AC-1.5 sign out and Back", "FR-004 another site can't sign you out", "AC-1.8 user without a house sees only the no-house screen"; integration "AC-1.8 a removed or deleted member counts as having no house".
  - **How to test manually**: sign in as `nohouse@example.com`: only the no-house screen; try `/profile`: back to no-house. Sign out, press Back: sign-in screen.

- [x] T021 [US1] Build the placeholder home screen in src/app/(app)/page.tsx
  - **Blocked by**: T020
  - **Covers**: AC-1.2
  - **Files**: src/app/(app)/layout.tsx (calls `requireMember()` for every members-only page), src/app/(app)/page.tsx, messages/*.json, tests/e2e/home.spec.ts; src/ui/components/Button.tsx (+ test) gains an optional `href`, so "Profile" is a link that looks like a button (contract updated).
  - **Acceptance criteria**: shows app name, house name, member name and avatar, links to Profile and Sign out; long names truncate.
  - **Tests**: e2e "AC-1.2 home shows house and member" in he and en.
  - **How to test manually**: sign in as Adult A: "Test House A", "Adult A" and the avatar are visible, laid out right-to-left.

- [x] T022 [US1] Build the profile screen with language and theme in src/app/(app)/profile/
  - **Blocked by**: T021
  - **Covers**: AC-1.3, AC-1.4, AC-1.9
  - **Files**: src/app/(app)/profile/page.tsx, src/app/(app)/profile/actions.ts (calls `identity.updateMyPreferences`), src/i18n/request.ts (member language after sign-in), src/app/layout.tsx (member theme class and house palette), src/lib/auth.ts (`getMembership`, once per request), messages/*.json, tests/e2e/profile.spec.ts, tests/e2e/fixtures.ts (a throwaway member per test, in the project's language, removed afterwards; home and expired-session tests now use it, since signed-in screens follow the member's language)
  - **Acceptance criteria**: language (עברית / English) and theme (Follow device / Light / Dark) are each picked from a row of `Chip`s with `selected` (no new component needed); switching language changes all text and direction immediately and persists across sign-out and devices; theme applies immediately and persists; Hebrew is the default for a new member.
  - **Tests**: e2e "AC-1.3 Hebrew is right-to-left by default", "AC-1.4 language persists across sessions", "AC-1.9 theme persists and follows device".
  - **How to test manually**: quickstart Scenario 1, steps 3–5, on your phone.

**Checkpoint**: MVP — sign in, language, theme, sign out work end to end.

---

## Phase 5: User Story 2 — Review every change safely (P1)

**Goal**: Preview links on the test database, migrations applied automatically, scheduled-job plumbing.

**Independent test**: quickstart Scenario 6.

- [x] T023 [US2] Wire Vercel environments and verify preview protection in .github/workflows/preview-protection.yml
  - **Blocked by**: T001 (owner completed the guide), T022
  - **Covers**: AC-2.2, AC-7.9, FR-051
  - **Files**: .github/workflows/preview-protection.yml (on every pull request, not Vercel's `deployment_status`, which Vercel no longer sends by default: decision #38), scripts/vercel-api.ts (read-only Vercel calls), scripts/check-vercel-env.ts (+ test), scripts/check-preview-protection.ts (+ test: finds the pull request's preview by commit through the Vercel API, waits until it's ready, requests it without credentials and expects a refusal), .github/workflows/ci.yml (job `branch-rules`), scripts/check-branch-rules.ts (+ test), docs/runbooks/accounts-setup.md (what the checks verify; the token also as a Dependabot secret). No vercel.json needed.
  - **Acceptance criteria**: each pull request gets a preview link using the `homi-test` settings (`HOMI_ENV=test`); an unauthenticated request to the preview is refused. A read-only check of `main`'s active rules through GitHub's API fails if pull requests, required checks (including "Manual test checklist") or the force-push block are missing (FR-051); while the repository is private, where GitHub's free plan has no rules, it passes with a note (product owner, 2026-12-03).
  - **Tests**: workflow check "AC-7.9 preview refuses unauthenticated visitors" (job `preview-protection`); workflow check "AC-2.2 preview environment points at the test project" (job `preview-environment`: scripts/check-vercel-env.ts lists the variables' names through the Vercel API with a read-only token, reads only Preview's `HOMI_ENV` and `NEXT_PUBLIC_SUPABASE_URL` values, and asserts `HOMI_ENV=test`, the `homi-test` Supabase URL, every Preview setting present, nothing shared with Production, secrets marked Sensitive, and no `TEST_USER_PASSWORD` in Production); unit tests of both scripts, including "AC-7.9" cases on a recorded refusal; unit "FR-051 branch rules check fails when a rule is missing" (on recorded API responses).
  - **How to test manually**: open the preview link in a private window: Vercel asks you to sign in. Signed in to Vercel: the app opens.

- [x] T024 [US2] Apply migrations and seed to the test project on pull requests in .github/workflows/migrate-test.yml
  - **Blocked by**: T023
  - **Covers**: AC-2.3, AC-2.4
  - **Files**: .github/workflows/migrate-test.yml (skipped for Dependabot and forks; one run at a time), scripts/test-project-settings.ts (+ test: the test project's keys and pooler address from Supabase's Management API, refuses the production project; decision #40), scripts/check-test-logins.ts (+ test). scripts/seed.ts needed no change: it already runs with `HOMI_ENV=test` and is safe to repeat.
  - **Acceptance criteria**: on every pull request push, migrations are applied to `homi-test` (`supabase db push`), then the seed is applied idempotently; a failing migration fails the check.
  - **Tests**: workflow run on this pull request; a scratch-branch migration with a syntax error fails "AC-2.3 migration failure fails the checks" (step "AC-2.3 apply migrations to homi-test"); workflow step "AC-2.4 test users can sign in to the test project", which after seeding signs in as each seeded login through Supabase Auth on `homi-test` and fails if any can't; unit tests of both scripts.
  - **How to test manually**: on the preview, sign in as Admin A and Adult A; both work.

- [x] T025 [US2] Apply migrations to production on merge in .github/workflows/migrate-prod.yml
  - **Blocked by**: T024
  - **Covers**: AC-2.7
  - **Files**: .github/workflows/migrate-prod.yml (one run at a time, in merge order), scripts/check-migrate-prod.ts (+ test), docs/architecture/architecture.md (migration rules paragraph), docs/runbooks/accounts-setup.md (part 1.6: GitHub's own email for failed workflow runs, which reaches the owner because the owner's merge starts the run; no new service)
  - **Acceptance criteria**: on push to `main`, migrations are applied to `homi-prod`; the seed never runs against production; a failure emails the owner.
  - **Tests**: workflow guard step "AC-2.7 production migration never seeds" (scripts/check-migrate-prod.ts, before anything is applied: the workflow has no step that seeds, sets `HOMI_ENV=production`, pushes only to the production project and uses no test-project secret; the production project reference is set and isn't the test project's); unit tests of that script, including "AC-2.7" cases that add a seed step.
  - **How to test manually**: after merging, the "Migrate production" run is green; the production app still loads.

- [x] T026 [US2] Add the job endpoint, heartbeat job and Supabase Cron schedule in src/app/api/jobs/[job]/route.ts
  - **Blocked by**: T024
  - **Covers**: FR-033 (and keeps free projects from pausing)
  - **Files**: src/app/api/jobs/[job]/route.ts (thin: reads JOB_SECRET), src/lib/jobs/handler.ts (401 before 404, then runs the job), src/lib/jobs/secret.ts (constant-time compare), src/lib/jobs/registry.ts (registry and the runner that records `platform.job_runs`), src/lib/jobs/heartbeat.ts, scripts/run-job.ts (+ test; `npm run job -- <name>` calls the running app's endpoint), supabase/migrations/0004_cron_heartbeat.sql (pg_cron and pg_net; `platform.call_job` reads `homi_app_url`, `homi_job_secret` and, on test, `homi_vercel_bypass` from Supabase Vault and sends nothing without them; `heartbeat` scheduled every 10 minutes), tests/integration/jobs.test.ts, README.md (running jobs by hand), docs/runbooks/accounts-setup.md (part 4.6: Vault values and Vercel's automation bypass secret), contracts (routes, environment), architecture.md, decisions.md (#43: on test the schedule calls the fixed test address with Vercel's Protection Bypass for Automation secret, product owner)
  - **Acceptance criteria**: wrong or missing secret → 401 (constant-time compare); unknown job → 404; `heartbeat` updates `platform.job_runs`, setting `platform.job_runs.last_status` as defined in [data-model.md](data-model.md) (`error` with the run still recorded when it fails); `npm run job -- heartbeat` works locally.
  - **Tests**: integration "FR-033 job endpoint rejects bad secrets", "FR-033 unknown job returns 404", "FR-033 heartbeat records a run", "FR-033 a failing job is recorded as error, and its changes are undone", and checks of the schedule (every 10 minutes, nothing sent without Vault values, only the database owner can send calls); unit tests of scripts/run-job.ts.
  - **How to test manually**: in the Supabase dashboard for `homi-test`, `platform.job_runs` shows `heartbeat` updated within the last 10 minutes.

---

## Phase 6: User Story 7 — Safe to publish, production-ready after every merge (P1)

**Goal**: Production is secure and shows only finished features.

**Independent test**: quickstart Scenarios 4 and 5.

- [x] T027 [US7] Add security headers and a nonce-based Content Security Policy in src/proxy.ts and next.config.ts
  - **Blocked by**: T022
  - **Covers**: AC-7.4
  - **Files**: src/lib/security-headers.ts (the policy and fixed headers, with unit tests), src/proxy.ts (CSP nonce), next.config.ts (headers), tests/e2e/headers.spec.ts. src/app/layout.tsx needed no change: Next.js adds the nonce to its own scripts and styles, and the app has no other inline scripts. Under `next dev` only, styles may be unsigned (hot reloading adds them), as decided in decision #36.
  - **Acceptance criteria**: every page response has CSP (nonce scripts, `connect-src` limited to self and the Supabase URL, `frame-ancestors 'none'`), HSTS, nosniff, Referrer-Policy, Permissions-Policy; the app works with the CSP (no console violations).
  - **Tests**: e2e "AC-7.4 security headers present" on a production build; e2e asserts no CSP violations during sign-in.
  - **How to test manually**: on the preview, open browser dev tools → Network → any page: the headers are listed; the Console shows no CSP errors.

- [x] T028 [P] [US7] Add release switches in src/lib/release.ts
  - **Blocked by**: T017
  - **Covers**: AC-7.6
  - **Files**: src/lib/release.ts, src/lib/release.test.ts, supabase/migrations/0003_release_foundation.sql (row `foundation`, off), tests/integration/release.test.ts, docs/runbooks/release-switches.md. Numbered 0003, before T026's cron migration (now 0004), because T028 was built first, while T023–T026 wait for the cloud accounts; migrations must reach production in number order. The `foundation` switch gates no page: Home, Profile and the other Foundation screens show in production regardless (product owner, 2026-12-02).
  - **Acceptance criteria**: `isReleased(feature)` is true in local and test; in production it reads `platform.release_switches.enabled_in_production` (as defined in [data-model.md](data-model.md)); gated pages return not found when off; flipping the row takes effect on the next request.
  - **Tests**: unit "AC-7.6 unreleased feature is hidden in production" (mocked env and table); integration reading a real row.
  - **How to test manually**: read the runbook; it shows exactly where in the Supabase dashboard to flip a switch.

- [x] T029 [P] [US7] Add the redacting logger and server error handling in src/lib/log.ts
  - **Blocked by**: T009
  - **Covers**: AC-7.7
  - **Files**: src/lib/log.ts, src/lib/log.test.ts, src/instrumentation.ts, src/app/dev/error/page.tsx (a made-up email in its error), tests/e2e/errors.spec.ts (the friendly-page test moved here from i18n.spec.ts). Server errors are logged from `onRequestError` in src/instrumentation.ts, not from src/app/error.tsx: that page runs in the browser, so it can't write to the server log. Next.js also prints failed pages itself, so the whole server console is redacted (`redactConsole`, decision #37).
  - **Acceptance criteria**: emails, tokens, JWTs, passwords and cookies are redacted from log output; unexpected errors show the translated friendly page.
  - **Tests**: unit "AC-7.7 log redacts personal data and secrets"; e2e (forced error route available only outside production) "AC-7.7 friendly error page".
  - **How to test manually**: on the preview, open the forced-error test page: a friendly message, no stack trace.

- [x] T030 [US7] Guard production from developer and test features in src/lib/env.ts and src/proxy.ts
  - **Blocked by**: T019, T027
  - **Covers**: AC-7.5, FR-045
  - **Files**: src/lib/env.ts (helper `isProduction`, used by the developer pages, the sign-in page and its password action), src/proxy.ts (`/dev` and everything under it → the translated page-not-found in production; the only test-only route is the deliberate-error page, `/dev/error`), src/proxy.test.ts, src/lib/env.test.ts, tests/e2e/production/guards.spec.ts (under `production/`, so it runs on the production-mode build)
  - **Acceptance criteria**: in production mode, `/dev/*` returns not found, the sign-in form has no email/password, the test-error route doesn't exist, and the app refuses to start with `TEST_USER_PASSWORD` set.
  - **Tests**: e2e on a production-mode build "AC-7.5 no developer pages or test sign-in in production".
  - **How to test manually**: quickstart Scenario 5.

- [x] T031 [P] [US7] Limit failed password sign-ins per email in src/lib/sign-in-limit.ts
  - **Blocked by**: T019
  - **Covers**: AC-7.8, FR-048
  - **Files**: supabase/migrations/0005_sign_in_limit.sql (`platform.sign_in_failures`, hashed emails only; `platform.sign_in_blocked` and `platform.record_sign_in_failure`, the only things a signed-out visitor can use), src/lib/db/transaction.ts (`withVisitorTransaction`, role `anon`), src/lib/sign-in-limit.ts, src/app/(auth)/sign-in/actions.ts (checks before asking Supabase, records wrong passwords), src/app/(auth)/sign-in/sign-in-error.ts (+ test), supabase/config.toml (why Supabase's own limits aren't Homi's), tests/integration/sign-in-limit.test.ts, tests/e2e/sign-in.spec.ts (wrong-password tests use a throwaway member or a random email, so seeded logins never get locked), docs: setup guide 2.4, architecture, data model, routes contract, decisions.md (#44), spec AC-7.8.
  - **Changed (product owner, 2026-12-04, decision #44)**: the task first relied on Supabase Auth's default limit. It can't protect one account: Supabase counts the caller's address, which is Homi's server on Vercel; password sign-in uses its token limit (a burst of 30, then one every 2 seconds), so nobody can see it by hand; and local Supabase enforces no limits at all.
  - **Acceptance criteria**: after 5 failed password sign-ins for one email within 15 minutes, further attempts for that email are refused, even with the right password, until those failures are 15 minutes old, with the translated "too many attempts" message. Unknown emails are counted the same way. Only a hash of the email is stored.
  - **Tests**: integration "AC-7.8 repeated failed sign-ins are rate limited", "AC-7.8 failures older than 15 minutes no longer count", "FR-006 only a hash of the email is stored", "FR-050 a signed-out visitor can't read or change the failures, only use the limit"; e2e "AC-7.8 repeated failed sign-ins are rate limited" (5 wrong passwords, then the right one is refused with the Hebrew message, and another email still gets the normal answer); unit "AC-7.8 Supabase's own refusal shows the translated message".
  - **How to test manually**: on the preview, sign in as a test login with a wrong password 5 times: each time "the email or password is incorrect". The 6th attempt, even with the right password, says "too many attempts, try again later". Another test login still signs in. After 15 minutes, the first one signs in again.

---

## Phase 7: User Story 3 — One themeable component set and its gallery (P2)

**Goal**: All 12 first components, reviewable in one gallery.

**Independent test**: quickstart Scenario 3.

- [x] T032 [US3] Add Checkbox and EmptyState in src/ui/components/
  - **Blocked by**: T012
  - **Covers**: AC-3.6 (for these components)
  - **Files**: src/ui/components/Checkbox.tsx, EmptyState.tsx, their tests, src/ui/index.ts, src/ui/primitives/checkbox.tsx (Radix checkbox in shadcn's style), src/ui/icons.tsx (`ListChecks`), src/app/dev/ui/page.tsx and CheckboxDemo.tsx (both in the gallery now), messages/*.json (demo text), tests/e2e/components.spec.ts, contracts/ui-components.md and docs/architecture/ui-components.md
  - **Acceptance criteria**: props as in the contract; large Checkbox has a 44×44 tap area; labels are clickable.
  - **Tests**: component tests for states and accessible names; e2e "AC-3.6 checkboxes are named by their label, toggled by tap or Space, and at least 44 × 44" and an EmptyState check in the gallery.
  - **How to test manually**: in the gallery (`/dev/ui`) on the preview: tap a checkbox and its label; the large one is easy to hit; the empty state reads well in Hebrew. Full review with the switches in T034.

- [x] T033 [US3] Add BottomSheet, Dialog and Toast in src/ui/components/
  - **Blocked by**: T032
  - **Covers**: AC-3.2 (overlays), AC-3.6 (for these components)
  - **Files**: src/ui/components/BottomSheet.tsx, Dialog.tsx, Toast.tsx (`toast()` and `Toaster`), Overlays.test.tsx, src/ui/toast-store.ts (+ test), src/ui/primitives/sheet.tsx, alert-dialog.tsx, toast.tsx (Radix in shadcn's style), src/ui/return-focus.ts, src/ui/style-nonce.ts (`get-nonce` 1.0.1, decision #45), src/ui/index.ts, src/ui/icons.tsx (`Trash2`), src/ui/tokens.css (`--overlay`), src/app/globals.css (animations), src/app/layout.tsx (`Toaster`), src/app/dev/ui/OverlaysDemo.tsx and page.tsx, messages/*.json, tests/e2e/components.spec.ts, tests/e2e/helpers.ts (`watchCspViolations`, moved from headers.spec.ts), contracts/ui-components.md, docs/architecture/ui-components.md, architecture.md, decisions.md
  - **Acceptance criteria**: overlays receive `dir` (slide direction correct in RTL and LTR); focus is trapped and returned; Escape closes; the danger Dialog uses the danger tone; Toast supports an action.
  - **Tests**: focus trap, Escape, focus return, `dir` and the danger tone need a real browser, so they are end-to-end tests in the gallery: "AC-3.6 the bottom sheet keeps focus inside, closes on Escape and gives focus back", "AC-3.6 dialogs start on Cancel, keep focus inside, close on Escape and give focus back", "AC-3.6 toasts show each tone, and Undo runs its action" (each also checks that opening adds no Content Security Policy violation). Unit: the toast list ("AC-3.2 toasts swipe away towards the end of the line", "AC-3.6 a toast with a button stays longer") and that the Toaster sends no HTML from the server.
  - **Changed (2026-12-05)**: `BottomSheet` takes `closeLabel` and `Dialog` takes `onOpenChange` (contract updated); the gallery shows them now rather than in T034, like T032's components.
  - **How to test manually**: in the gallery (`/dev/ui`) on the preview: open the quick-add sheet, the two dialogs and each toast; full review with the switches in T034.

- [x] T034 [US3] Build the component gallery at src/app/dev/ui/page.tsx
  - **Blocked by**: T030, T033
  - **Covers**: AC-3.1, AC-3.2, AC-3.3, AC-3.4, AC-3.5, AC-3.6
  - **Files**: src/app/dev/ui/page.tsx, GallerySwitches.tsx, src/app/dev/ui/sections/*.tsx (one per component, plus GallerySection.tsx and sample-people.ts; CheckboxDemo and OverlaysDemo moved here), src/lib/gallery-preview.ts (+ test; read in src/app/layout.tsx and src/i18n/request.ts), messages/*.json (`gallery`), tests/e2e/gallery.spec.ts (axe checks, tap sizes, direction), tests/e2e/production/gallery.spec.ts, tests/e2e/components.spec.ts (its direction and every-button tests moved to gallery.spec.ts), `@axe-core/playwright` 4.14.0 (dev), contracts/routes.md, docs/architecture/ui-components.md, architecture.md, decisions.md (#47), quickstart Scenario 3
  - **Changed (2026-12-05)**: the switches are in the address (`/dev/ui?lang=en&theme=dark&palette=rose`, decision #47), because language, theme and palette are set on `<html>` by the root layout. Direction is checked by measuring the page (headings at the start edge, icons flipped, nothing cut, overlapping or wider than the screen) rather than with screenshot snapshots, which differ between a Mac and the Linux CI runner and would need a stored image per phone and language.
  - **Acceptance criteria**: every component, variant, size and state from the contract; switches for language, theme and the 6 palettes; accent changes only accent elements; not found in production.
  - **Tests**: e2e "AC-3.1 gallery lists every component", "AC-3.2 mirrors in RTL", "AC-3.3 dark theme", "AC-3.4 accent palette switch", "AC-3.5 gallery not found in production", "AC-3.6 accessibility and tap targets" (axe, zero violations).
  - **How to test manually**: on your phone, open `/dev/ui` on the preview; switch language, theme and each palette; nothing is clipped, overlapping or wrongly mirrored.

---

## Phase 8: User Story 4 — Install Homi to the home screen (P2)

- [x] T035 [US4] Add the app manifest, icons and iOS metadata in src/app/manifest.ts and public/icons/
  - **Blocked by**: T021
  - **Covers**: AC-4.1, AC-4.2, AC-4.3
  - **Files**: src/app/manifest.ts, public/icons/* (192, 512, maskable 192 and 512, made from the Homi logo in docs/brand/: homi-icon.svg, and homi-icon-maskable.svg for maskable), src/app/apple-icon.png (the 180 px Apple touch icon, from homi-icon-maskable.svg), src/ui/app-icons.ts (+ test: the list of icon files and sizes), scripts/make-icons.ts (`npm run icons`), src/ui/theme.ts (`themeBackgrounds`, `themeColors`, + test), src/app/layout.tsx (apple-mobile-web-app meta, theme-color per scheme or per the member's theme), tests/e2e/manifest.spec.ts, tests/e2e/production/install.spec.ts, README, ui-ux.md, routes contract, architecture.md, decisions.md (#48)
  - **Changed (2026-12-05)**: no service worker: Chrome's install criteria no longer need one (decision #48). The Apple touch icon is Next.js's `apple-icon.png` file in src/app/, like `icon.svg`, because setting icons in the layout's metadata dropped the browser-tab icon. The manifest has one loading colour (the light background); the `theme-color` tags follow the theme.
  - **Acceptance criteria**: manifest name and short name "Homi", `display: standalone`, icons of the required sizes, theme and background colours per theme.
  - **Tests**: e2e "AC-4.3 manifest is valid and opens standalone" (fields, icon URLs resolve, sizes correct, theme background) and "AC-4.3 a member's chosen theme sets one bar colour"; e2e "AC-4.1 iOS home-screen metadata present" (Apple touch icon 180 px resolves, `apple-mobile-web-app-capable`, title "Homi", status-bar style); e2e "AC-4.2 Android install criteria met" (manifest name, short name, start URL, standalone display, 192 and 512 px icons including maskable, served over HTTPS in the production build, service worker registered if Chrome requires one). Installing on real phones is the manual step.
  - **How to test manually**: iPhone Safari → Share → Add to Home Screen: "Homi" with its icon, opens full-screen. Android Chrome → Install app: same.

---

## Phase 9: User Story 6 — Nightly backup (P3)

Must be merged and rehearsed **before the `foundation` switch is turned on and before any real house exists**.

- [x] T036 [US6] Add the nightly encrypted backup to Google Drive in .github/workflows/backup.yml
  - **Blocked by**: T001 (age key and Drive token in place), T025
  - **Covers**: AC-6.1, AC-6.2, AC-6.4
  - **Files**: .github/workflows/backup.yml, scripts/backup/prune.sh, scripts/backup/prune.test.ts (pruning logic on a fake listing), scripts/check-backup.ts (+ test: workflow lint, settings check, leftover check), accounts-setup.md (part 6.3, part 1.6), README, architecture.md, decisions.md (#49), research.md (R17 as built)
  - **Changed (2026-12-06)**: the dump is the Supabase CLI's `db dump --remote` in three parts (roles, schema, data), packed and gzipped before age, instead of a custom-format `pg_dump`: the CLI already connects to production the way `Migrate production` does and runs the matching `pg_dump`. The workflow also runs on pull requests that change the backup, so the manual test can be done before merging. The product owner chose to set up Drive while the Google app is still in Testing and reconnect it weekly until it's published (decision #49).
  - **Acceptance criteria**: nightly at 00:30 UTC and on manual run: dump → `age -r $BACKUP_AGE_PUBLIC_KEY` → rclone upload; keeps the newest 30; no plain or encrypted data in logs or artifacts; a failure emails the owner (GitHub default).
  - **Tests**: unit "AC-6.2 keeps the newest 30 copies"; workflow assertion "AC-6.1 no artifacts uploaded" (the workflow lint fails if `upload-artifact` or a cache is used, and the last step, run even after a failure, fails if a dump, copy or Drive connection file is left in the workspace or the runner's temporary folder); workflow lint "AC-6.4 backup failures are not suppressed" (no `continue-on-error`, `|| true` or `set +e`, every step in bash that stops on error, so GitHub's failure notification fires).
  - **Manual-only exception (constitution IV)**: AC-6.4's actual email can't be automated, because it depends on GitHub's email delivery to the owner's inbox. Closest automated check: the workflow lint above. Listed in the coverage script's exceptions.
  - **How to test manually**: run the "Backup" workflow by hand: a new `.age` file appears in your Drive folder; the log shows only step names. Then temporarily break the Drive token secret, re-run, and check you receive GitHub's failure email; restore the secret.

- [x] T037 [US6] Write and rehearse the restore runbook in docs/runbooks/restore-backup.md
  - **Blocked by**: T036
  - **Covers**: AC-6.3, FR-037
  - **Files**: docs/runbooks/restore-backup.md, scripts/backup/verify-restore.ts (`npm run backup:verify`; restores into a throwaway local Supabase database and compares row counts with the copy and the source; + test), README, architecture.md, decisions.md (#50), research.md (R17)
  - **Changed (2026-12-06)**: built in the same pull request as T036, at the product owner's request (all backup work together). The script is TypeScript, not shell, so its counting and comparison are unit-tested. It restores into a second local Supabase database of its own (`homi-restore`, port 54432), so the development database is untouched, and runs psql inside that database's container, so nothing new needs installing (decision #50).
  - **Acceptance criteria**: following the runbook with the private key restores into an empty database with matching row counts; without the key the file can't be read.
  - **Tests**: unit "AC-6.3 restore matches source row counts" (and the failure cases) on the comparison; the script prints the same line when run during the rehearsal, and its report (names and counts only) is attached to the pull request. Rehearsed locally on the development database (43 tables, all matching).
  - **How to test manually**: together, run the rehearsal: download the latest copy, decrypt with your key, restore locally, compare counts.

---

## Phase 10: Polish and release

- [x] T038 Add acceptance-coverage checking and finish the docs in scripts/check-ac.ts and README.md
  - **Blocked by**: T034, T035, T037
  - **Covers**: SC-008
  - **Files**: scripts/check-ac.ts (+ test; `npm run check:ac`, also part of `npm run check`; every AC id in spec.md appears in a test name, or is a manual-only exception declared in tasks.md with its reason, per constitution IV), .github/workflows/ci.yml (job `acceptance-coverage`), README.md (status, runbooks, signing in locally, acceptance coverage, component gallery, release switches), docs/architecture/* (Testing section, backup row, change-log lines, decision #51), quickstart.md (Scenario 9)
  - **Changed (2026-12-06)**: built on top of the T036/T037 pull request before it merged, at the product owner's request, so it merges after that one. A test name is a unit, integration or end-to-end test's name, a database test's description, or a CI step's or job's name (decision #51); AC-2.3 is covered only by its `migrate-test` step. The README already covered local development, test users, jobs and backups; it gained the rest.
  - **Acceptance criteria**: the check lists any uncovered AC id and fails; currently zero uncovered; README lets a newcomer run the app in under 15 minutes (SC-006).
  - **Tests**: unit tests for `check-ac.ts`.
  - **How to test manually**: on a fresh clone, follow the README with a timer.

- [ ] T039 Release Foundation to production and record the results in specs/001-foundation/release-notes.md (owner)
  - **Blocked by**: T038
  - **Covers**: SC-001, SC-002, SC-003, SC-005, SC-007, SC-009, SC-010, SC-011
  - **Files**: specs/001-foundation/release-notes.md (results of the checks below)
  - **Acceptance criteria**: quickstart Scenarios 1–9 pass on the preview and, where applicable, on production; an external header checker shows no missing recommended headers (SC-010); a full-history secret scan is clean (SC-009); then the owner turns on the `foundation` switch.
  - **Tests**: the full CI suite on `main`.
  - **How to test manually**: run every quickstart scenario; record results in `release-notes.md`; flip the switch.

---

## Dependencies and execution order

**Phases**

```
Setup (T001–T006)
   └─> Foundational (T007–T012)
          └─> US5 data rules (T013–T017)
                 └─> US1 sign-in (T018–T022)  ← MVP
                        ├─> US2 review pipeline (T023–T026)   [needs T001 done by owner]
                        ├─> US7 security (T027–T031)
                        │      └─> US3 gallery (T032–T034)
                        └─> US4 install (T035)
                                    US6 backup (T036–T037)   [needs T001, T025]
                                           └─> Polish and release (T038–T039)
```

**Stories**

- US5 blocks US1 (members table and seed).
- US1 blocks US2, US7 and US4 (they need the signed-in app).
- US3's gallery (T034) needs US7's production guard (T030).
- US6 needs production migrations (T025) and the owner's keys (T001).

**Within each pull request:** tests are written in the same pull request as the behaviour; the pull request isn't merged until CI is green and the manual checklist is ticked.

## Parallel opportunities

Since work happens one pull request at a time, "parallel" here means **no ordering constraint**. These can be done in any order once their blockers are merged:

- T004, T005, T006 (after T003)
- T008, T009, T010 (after their blockers)
- T028, T029, T031 (within US7)
- T032 can start right after T012, while US1 is in progress.

## Implementation strategy

1. **MVP:** Setup → Foundational → US5 → US1 (T001–T022). You can sign in, switch language and theme, and sign out locally. The data rules are proven by tests.
2. **Reviewable:** US2 (T023–T026). Every later change gets a protected preview on the test database.
3. **Production-safe:** US7 (T027–T031).
4. **Complete foundation:** US3, US4, US6, then Polish and release (T032–T039).

The `foundation` release switch stays off in production until T039.

## Notes

- **39 tasks**, each one pull request.
- Field constraints are cited from [data-model.md](data-model.md) by their exact names (T010, T013, T014, T017, T026, T028), not repeated here.
- 2026-12-01: Amended after `/speckit-analyze`: manual-only exception for AC-6.4 only; new automated checks for AC-4.1, AC-4.2, FR-050 and FR-051; exact field citations; expired-session, house-restore and rate-limit details; Chip-based pickers on the profile screen.
- If a task turns out larger than one sitting to review, it's split before starting, and this file is updated.
