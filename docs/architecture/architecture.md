# Architecture

Homi is one Next.js app on Vercel, backed by Supabase, organised as a modular monolith. This document explains how the pieces fit. The tables are in [data-model.md](data-model.md); the reasons behind each choice are in [decisions.md](decisions.md).

## Change log

- 2026-11-30: First version.

## At a glance

| Piece | Runs on | Responsible for |
| --- | --- | --- |
| Next.js app (React + Node, TypeScript) | Vercel (Hobby, free) | Screens, server actions and API routes, all business logic in modules, scheduled-job endpoints, sending push notifications |
| Postgres | Supabase (Free) | All data, one schema per module, Row Level Security, audit triggers |
| Supabase Auth | Supabase | Google sign-in (production), email + password (local and test only) |
| Supabase Storage | Supabase | Photos and document files, per-house paths, access rules |
| Supabase Realtime | Supabase | Live updates of the current shopping list on every phone |
| Supabase Cron (pg_cron + pg_net) | Supabase | Calls the app's protected job endpoints every minute / daily |
| Nightly backup | GitHub Actions (free) | `pg_dump` of the production database to private storage |

## Repository layout

```
homi/
  .specify/            Spec Kit: constitution, templates, scripts
  docs/product/        product documents (behaviour)
  docs/architecture/   this document, data model, decisions, UI components
  specs/               one folder per feature: spec.md, plan.md, tasks.md
  supabase/            migrations, seed data, local config
  src/app/             Next.js routes: screens, server actions, API and job endpoints
  src/modules/         identity, tasks, finance, shopping, documents, notifications
  src/ui/              shared component library (design system)
  src/lib/             cross-cutting helpers: db client, auth, i18n, money, dates
  tests/e2e/           Playwright end-to-end tests
```

One repository, one deployable app. No monorepo tooling until there is a second deployable.

## Modules

| Module | Owns | Database schema |
| --- | --- | --- |
| `identity` | houses, members, roles, invites, house settings | `identity` |
| `tasks` | tasks, repeating series, rotation, comments, events, participants, calendar queries | `tasks` |
| `finance` | expenses, month allocations, recurring bills and periods, income, categories, stores, budgets, dashboard queries | `finance` |
| `shopping` | lists, regular items, cycles, cycle items | `shopping` |
| `documents` | documents and their renewal link | `documents` |
| `notifications` | push subscriptions, preferences, quiet hours, the notification queue and in-app list, weekly digest | `notifications` |

Shared infrastructure (not a business module): the audit log (`platform` schema), the database client, auth helpers, i18n, money and date utilities in `src/lib/`.

### Module structure

```
src/modules/finance/
  index.ts        public API: the only file other code may import
  commands/       functions that change data (createExpense, finishShoppingTrip...)
  queries/        functions that read data (monthSummary, listExpenses...)
  schemas.ts      Zod input schemas and the types derived from them
  db/             internal data access for this module's schema only
  *.test.ts       unit and integration tests next to the code
```

### Boundary rules

1. Other code imports only `src/modules/<module>/index.ts`. A lint rule fails the build on any deeper import across modules.
2. A module's SQL touches only its own schema. Foreign keys across schemas are allowed only to `identity.houses` and `identity.members` (every row belongs to a house and points to members).
3. Cross-module effects are **direct calls** to public functions. When both sides must succeed together, the caller passes its transaction so they commit or roll back as one. Examples:
    - `shopping.finishCycle()` calls `finance.createShoppingExpenses()` in the same transaction.
    - The daily documents job calls `tasks.createRenewalTask()`.
    - `identity.removeMember()` calls `tasks.returnOpenTasksToPool()`.
4. Screens that combine modules (Today, the weekly digest) compose public query functions, never tables.

## Requests and data access

- Screens are React Server Components where possible; changes go through **server actions** (or route handlers) that call module commands.
- Every input is validated with the module's Zod schema before anything else runs.
- Server code reads the signed-in user's session, resolves their member and house, and passes that context explicitly into module functions.
- Database access from server code uses the user's session, so Row Level Security applies as a second line of defence. The service-role key (which bypasses RLS) is used only by scheduled jobs, and only server-side.
- The browser talks to Supabase directly in exactly two places: sign-in, and the realtime subscription to the current shopping list. Both are protected by RLS.

## Notifications: the one queue

Sending a push notification is a network call to Apple or Google that can be slow or fail, can't be part of a database transaction, must not be lost, must not fire for a change that rolled back, and sometimes must wait for quiet hours. So notifications use a queue; nothing else does.

1. A module calls `notifications.enqueue(tx, {...})` **inside its own transaction**. The row is saved if and only if the change is saved.
2. `enqueue` applies preferences and quiet hours and sets `deliver_after`.
3. The sender job (every minute) picks rows with `deliver_after <= now()` and `sent_at is null`, locking them so two runs never send the same row, sends them with the Web Push protocol, then records `sent_at`, `attempts` and `last_error`. Failed rows are retried with back-off; dead subscriptions are removed.
4. For speed, the action that enqueued also triggers the sender right after commit, so most notifications go out within seconds; the every-minute job is the safety net.
5. The same table is the in-app notification list.

## Scheduled jobs

Vercel Hobby only allows daily cron jobs, so Supabase Cron calls the app's job endpoints (`/api/jobs/*`), authenticated with a shared secret.

| Job | Schedule | Module |
| --- | --- | --- |
| Send queued notifications | Every minute | notifications |
| Due task and event reminders | Every 5 minutes | tasks |
| Unassigned tasks due within 2 days | Hourly | tasks |
| Create upcoming occurrences of repeating tasks (60 days ahead) | Daily | tasks |
| Create recurring bill periods and monthly income entries | Daily | finance |
| Documents entering their 30-day renewal window | Daily | documents |
| Weekly digest | Hourly check; sends at each house's Sunday-morning time | notifications |

Every job is idempotent: running it twice produces the same result. Locally, each job can be triggered by hand with one command.

## Realtime shopping list

Phones viewing the current list subscribe to changes in `shopping.cycle_items` for that cycle. Writes still go through server actions; the subscription only delivers the result to other phones. RLS limits the subscription to the member's own house.

## Files

- Photos are resized on the device before upload (longest side about 1600 px, JPEG/WebP, target under 300 KB) to stay within the 1 GB storage and 5 GB monthly traffic limits.
- Files live in private buckets under `<house_id>/<module>/<id>/...`. Access rules allow only members of that house. The app shows files through short-lived signed URLs.
- ID documents store no file at all (product rule).

## Internationalisation

- Hebrew (default, RTL) and English (LTR). The `<html>` `dir` and `lang` follow the member's language.
- All strings live in message files per language; no hard-coded text in components.
- Layout uses logical CSS (start/end). Directional icons flip in RTL.
- Money is formatted with `Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' })` from agorot; dates with the house time zone.

## Environments

| Environment | App | Database | Sign-in | Data |
| --- | --- | --- | --- | --- |
| Local | `next dev` on your machine | Supabase in Docker (`supabase start`) | Email + password test users | Seed file, reset any time |
| Preview / test | Vercel preview link per pull request | Supabase project "homi-test" | Email + password test users, and Google | Seed data |
| Production | Vercel production | Supabase project "homi-prod" | Google only | Real data, nightly backup |

Database changes are migrations in `supabase/migrations/`. They are applied to the test project when a pull request is opened and to production when it merges. Because work happens one task at a time, the shared test database is acceptable; if two open pull requests ever conflict, the older one is merged or rebased first.

## Testing

| Level | Tool | What it covers |
| --- | --- | --- |
| Unit | Vitest | Pure logic: bill spreading across months, rotation order, repeat rules, quiet hours, money formatting |
| Integration | Vitest + local Supabase | Module commands and queries against a real database, RLS and house isolation, soft delete, audit |
| End-to-end | Playwright (phone viewport, Hebrew and English) | User journeys from each spec's acceptance criteria |

CI (GitHub Actions) runs lint, type checks, all tests and a production build on every pull request.

## Manual review before merge

Because not every line can be reviewed, every pull request is tested by hand before merge:

1. The pull request description lists what changed, why, and a **How to test** checklist taken from the task's acceptance criteria.
2. Vercel posts a preview link. It runs against the test database with seeded users and houses.
3. The product owner signs in as a test user (or with Google), runs the checklist on a phone and ticks it off.
4. UI changes can also be checked in isolation in the component gallery at `/dev/ui` on the preview (never shown in production).
5. Merge only when CI is green and the checklist is complete.

## Backups

A GitHub Actions workflow runs nightly, takes a `pg_dump` of the production database and stores it encrypted in private storage, keeping the last 30. Restoring from a backup is tested once before real data goes in. This is required before production launch (constitution, Technical Constraints).

## Free-tier limits to watch

Checked 2026-11-30 against [Supabase pricing](https://supabase.com/pricing): 500 MB database, 1 GB file storage (50 MB max per file), 5 GB egress plus 5 GB cached egress per month, 50,000 monthly active users, 200 concurrent realtime connections, 2 million realtime messages per month, 500,000 Edge Function invocations, 2 active projects, pause after one week of inactivity, no automatic backups, 1-day logs.
