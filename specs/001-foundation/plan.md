# Implementation Plan: Foundation

**Branch**: `001-foundation/spec` (planning); each task gets `001-foundation/<task-id>` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-foundation/spec.md` (approved 2026-12-01)

## Summary

Build the empty-but-production-ready Homi app:
- a Next.js 16 app on Vercel and Supabase that signs people in (Google in production; email + password test users locally and on protected previews), and shows a placeholder home and a profile screen in Hebrew (right-to-left) or English, light or dark;
- a shared, themeable, right-to-left-aware component library and its `/dev/ui` gallery;
- an installable app manifest;
- database-enforced house isolation, soft delete and audit for every household table, through one `platform.enable_household_table()` call plus a convention test;
- release switches so `main` is always safe for production;
- CI with separate checks, including secret scanning and a manual-test-checklist gate;
- migrations applied to the test and production databases automatically;
- a nightly backup encrypted for the owner's key and stored in the owner's Google Drive.

Decisions and their reasons: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript (strict), the newest version supported by Next.js 16 at setup (R1); Node 24; SQL (Postgres 17 on Supabase)

**Primary Dependencies**: Next.js 16, React 19, @supabase/ssr + supabase-js (auth, storage, realtime), postgres + Kysely + kysely-codegen (data access, R2), next-intl 4 (R4), Tailwind CSS 4 + shadcn/ui (RTL) + lucide-react (R5), Zod 4 (validation, env)

**Storage**: Supabase Postgres (`platform`, `identity` schemas in this spec); Supabase Storage not used yet

**Testing**: Vitest 5 (unit, integration), pgTAP via `supabase test db` (conventions, isolation), Playwright 1.65 (e2e, two phone profiles × two languages), axe for accessibility (R18)

**Target Platform**: Mobile browsers first (iOS Safari 17+, Android Chrome), installable as a home-screen app; desktop browsers supported

**Project Type**: Web application (single Next.js app, modular monolith)

**Performance Goals**: Signed-in home visible within 2 seconds on a mid-range phone on 4G; SC-001 (under 30 seconds from link to home, including typing)

**Constraints**:
- free tiers only (Vercel Hobby, Supabase Free, GitHub public repository)
- no secrets in the repository
- `main` releasable at all times
- backward-compatible migrations (R14)

**Scale/Scope**: 2–3 houses, under 20 users; in this spec 5 screens (sign-in, home placeholder, profile, no-house, gallery) and 12 components

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | The spec traces to `00-overview.md` and `ui-ux.md`; no product behaviour is invented. The minimal profile and "no house" screens are noted in the spec as interim. | Pass |
| II. Module boundaries | `src/modules/identity` with `index.ts` only; its tables live in the `identity` schema; dependency-cruiser enforces boundaries (R8). Cross-module transactions are possible through the shared transaction (R2); no event bus. | Pass |
| III. Data safety | `platform.enable_household_table` + triggers + pgTAP convention test (R10); money rule enforced by the convention test; time zone on the house. | Pass |
| IV. Every acceptance criterion tested | AC ids in test names; `npm run check:ac` (R18); quickstart lists manual steps. | Pass |
| V. Simplicity and zero cost | All services on free tiers; one app, no extra services beyond decision log #3, #4, #18. Kysely is added for a present need: cross-module transactions (R2). | Pass |
| VI. Mobile-first, Hebrew-first, one design system | next-intl with server-set `dir`; logical-only lint rule; shadcn RTL; `@/ui` wrappers only; e2e at phone size in both languages. | Pass |
| VII. Reviewable by a human | Tasks sized to one pull request each; pull request template; "Manual test checklist" required check (R14). | Pass |
| VIII. Public repository, production-ready | Env validation and `.env.example` names only (R12); gitleaks + push protection; npm audit + Dependabot; security headers (R13); release switches (R11); protected previews; backups encrypted to the owner's key, stored in Drive (R17); test sign-in impossible in production (R3, env contract). | Pass |

**Post-design re-check (after Phase 1):** Pass. No violations, so Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/001-foundation/
├── spec.md
├── plan.md              # This file
├── research.md          # Decisions R1–R18
├── data-model.md        # platform + minimal identity tables
├── quickstart.md        # Validation scenarios
├── contracts/
│   ├── environment.md   # Every setting, where it lives
│   ├── routes.md        # Every route and its behaviour
│   └── ui-components.md # @/ui public API
├── checklists/requirements.md
└── tasks.md             # Next step (/speckit-tasks)
```

### Source Code (repository root)

```text
.github/
├── workflows/
│   ├── ci.yml                 # secrets, audit, lint, types, boundaries, unit, db, integration, e2e, build
│   ├── pr-checklist.yml       # fails until every "How to test" box is ticked
│   ├── migrate-test.yml       # PR → apply migrations + seed to homi-test
│   ├── migrate-prod.yml       # merge to main → apply migrations to homi-prod
│   └── backup.yml             # nightly encrypted backup to Drive
├── dependabot.yml
└── pull_request_template.md

docs/runbooks/
├── restore-backup.md
├── leaked-secret.md
└── accounts-setup.md          # step-by-step for the owner's one-time account setup

messages/
├── he.json
└── en.json

public/icons/                  # placeholder Homi icons (192, 512, maskable, apple-touch)

scripts/
├── setup-local.ts             # starts Supabase, writes .env.local, migrates, seeds
├── seed.ts                    # test users + houses; refuses in production
├── run-job.ts                 # npm run job -- <name>
└── check-ac.ts                # every AC id appears in a test name

src/
├── app/
│   ├── layout.tsx             # <html lang dir class>, fonts, providers
│   ├── manifest.ts
│   ├── error.tsx, global-error.tsx, not-found.tsx
│   ├── (auth)/sign-in/page.tsx
│   ├── auth/callback/route.ts
│   ├── sign-out/route.ts
│   ├── (app)/page.tsx         # placeholder home
│   ├── (app)/profile/page.tsx
│   ├── no-house/page.tsx
│   ├── dev/ui/page.tsx        # gallery (notFound in production)
│   ├── api/jobs/[job]/route.ts
│   └── api/health/route.ts
├── proxy.ts                   # auth redirects, CSP nonce, no-house routing
├── i18n/                      # next-intl request config, locale resolution
├── lib/
│   ├── env.ts                 # Zod-validated settings (R12)
│   ├── db/                    # postgres + Kysely, withUserTransaction(), generated types
│   ├── supabase/              # server and browser clients (@supabase/ssr)
│   ├── auth.ts                # getSession(), requireMember()
│   ├── release.ts             # isReleased(feature)
│   ├── jobs/                  # job registry + heartbeat
│   ├── log.ts                 # redacting logger
│   └── format.ts              # money (agorot) and dates (house time zone)
├── modules/
│   └── identity/
│       ├── index.ts           # public: getCurrentMember, updateMyPreferences, ...
│       ├── queries/
│       ├── commands/
│       ├── schemas.ts
│       └── db/
└── ui/
    ├── index.ts               # public: Text, Button, ... (the only UI import path)
    ├── tokens.css             # tokens, 6 palettes, 12 member colours, light/dark
    ├── primitives/            # shadcn-generated (RTL), not imported by screens
    └── components/            # our wrappers + their tests

supabase/
├── config.toml                # local: email sign-in on, rate limits
├── migrations/                # platform schema, identity tables, release switches, job runs
└── tests/                     # pgTAP: conventions, isolation, soft delete, audit

tests/
├── integration/               # Vitest against local Supabase
└── e2e/                       # Playwright: auth, i18n, theme, gallery, headers, install manifest

.dependency-cruiser.cjs
eslint.config.mjs
.gitleaks.toml
.env.example
```

**Structure Decision**: A single Next.js application at the repository root, as in [architecture.md](../../docs/architecture/architecture.md#repository-layout). The only module in this spec is `identity` (minimal); shared infrastructure lives in `src/lib` and the `platform` schema.

## Build order (input for `/speckit-tasks`)

Each step becomes one or more small pull requests. The first pull request can't be checked by CI that doesn't exist yet, so step 1 is reviewed by running it locally.

1. **Accounts and repository setup (owner, guided):** follow `docs/runbooks/accounts-setup.md`:
   - make the GitHub repository public, with secret scanning, push protection and branch rules on `main`
   - Vercel project with Standard Protection
   - Supabase `homi-test` and `homi-prod` projects
   - the Google Cloud OAuth client for sign-in
   - an age key pair, with the private key in your password manager
   - the Drive folder and its rclone token
2. **Skeleton:** Next.js app, TypeScript strict, Prettier and ESLint (including the logical-direction and no-literal-text rules), `src/lib/env.ts` with `.env.example`, health route, error pages.
3. **CI baseline:** `ci.yml` with secrets, audit, lint, types, boundaries (dependency-cruiser config) and build; Dependabot; `pr-checklist.yml`. From here on, every pull request is checked.
4. **Local database and platform schema:** Supabase config, `platform` schema, functions and triggers, `release_switches`, `job_runs`; pgTAP convention and audit tests; Kysely setup with `withUserTransaction` and generated types.
5. **Identity (minimal) and seed:** `identity.houses` and `identity.members` via `enable_household_table`; seed script; `setup-local` and `db:reset`; isolation integration tests (AC-5.1–5.4).
6. **Sign-in and sessions:** request proxy, sign-in screen (Google plus test sign-in outside production), callback, sign-out, no-house routing (AC-1.1, 1.2, 1.5–1.8).
7. **Languages and theme:** next-intl, server-set direction, messages, profile screen with language and theme (AC-1.3, 1.4, 1.9).
8. **Design system:** tokens, palettes, member colours with the contrast test; shadcn RTL primitives; wrappers in batches (text and buttons → inputs and selection → overlays: BottomSheet, Dialog, Toast → Card, Avatar, Chip, EmptyState); the `/dev/ui` gallery with e2e accessibility, tap-size and direction checks (AC-3.x).
9. **Placeholder home and installable app:** home screen from components, manifest and icons, iOS meta tags (AC-1.2, 4.x).
10. **Security baseline:** CSP nonce and headers with e2e header test, redacting logger, release switches helper (AC-7.4–7.7).
11. **Environments and migrations:** `migrate-test.yml` (PR → test project + seed), `migrate-prod.yml` (merge → production), Vercel environment variables, Supabase Cron `heartbeat` job route and `run-job` script (AC-2.2–2.4, 2.7, 7.9).
12. **End-to-end suite in CI:** Playwright with local Supabase in the runner; `check:ac` coverage script (AC-2.1, SC-008).
13. **Backup and runbooks:** `backup.yml`, `restore-backup.md` rehearsal, `leaked-secret.md` (AC-6.x). Must be merged before the `foundation` switch is turned on and before any real house exists.
14. **Release:** the owner runs the quickstart on the preview and on production; turns on the `foundation` switch; checks headers with an external checker (SC-010).

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| Before step 2 | Switch this repository's git author email to your GitHub "noreply" address; we re-author the one unpushed commit. | Handled together |
| Step 1 | Create the accounts and settings listed in build-order step 1. | `docs/runbooks/accounts-setup.md` (written in step 1) |
| Every pull request | Run its "How to test" steps on the preview link and tick the boxes. | Pull request template |
| Step 13 | Hold the backup private key; take part in the restore rehearsal. | `restore-backup.md` |
| Step 14 | Turn on the `foundation` release switch in production. | Supabase dashboard |

## Risks

| Risk | Mitigation |
| --- | --- |
| Next.js 16 / TypeScript / ESLint major versions not yet compatible with each other | Pin versions known to work together at setup (R1); Dependabot proposes upgrades one at a time. |
| Supabase Free project pauses after a week without activity | The `heartbeat` cron job hits the database every 10 minutes in both projects. |
| Google Drive token expiry or quota rules (R17) | `drive.file` scope, consent screen "In production", nightly use; a failure email surfaces it within a day. |
| A migration and new code briefly out of step after merge | Backward-compatible (expand/contract) migrations rule (R14). |
| Previews share one test database | Work is one task at a time; `migrate-test` re-applies on each push. |

## Complexity Tracking

No constitution violations. Nothing to justify.
