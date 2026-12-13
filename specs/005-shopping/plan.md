# Implementation Plan: Shopping lists

**Branch**: `005-shopping/plan` (planning); then the phase branch `005-shopping/phase`, with each task on `005-shopping/<task-id>` (constitution, "Trial: phase branches") | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-shopping/spec.md` (approved and merged 2026-12-12, PR #88)

## Summary

Move the household's shopping list from WhatsApp into Homi:
- one Supermarket list, shared and live on every phone;
- new lists start from the house's regular items;
- shopping mode with big checkboxes;
- "Finish shopping" turns the receipt's must and not-must amounts into expenses in money;
- unchecked items carry over;
- quick lists, history, "I'm going shopping" and a "Shopping" setup step.

**How:** a new `shopping` module and schema, on the rules of specs 001–003 and the app frame of spec 006.

- **Live updates carry no house data.** After each change the database sends "list X changed" on a private channel only the house's members can join. Each phone then reloads the list from the server, as it does today (research R2). Nothing in the browser reads the database.
- **Finishing is one transaction with money.** The trip is locked, its expenses are created through finance's public function, and the next list is started. Either all of it happens or none of it, and a second "Finish" is refused (R4).
- **Money stays the source of truth for amounts.** History shows the expenses as they are now in money (R5).
- **Behind a new `shopping` release switch**, shown only when `finance` is on too (R10).

No new dependency and no new service. Supabase Realtime is part of the Supabase project we already use, and the architecture already planned it for this list.

Decisions and their reasons: [research.md](research.md). Tables and rules: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/shopping-module.md](contracts/shopping-module.md). Manual validation: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase): unchanged

**Primary Dependencies**: unchanged. Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr + supabase-js 2.119 (now also for Realtime in the browser), next-intl 4, Tailwind 4 + shadcn/ui, Zod 4. No new packages.

**Storage**: Supabase Postgres, new schema `shopping` (4 household tables); a policy on `realtime.messages`; small changes to `identity` and `platform`; three new finance functions, no finance table changes

**Testing**: Vitest (unit, integration, including a real Realtime subscription locally), pgTAP, Playwright (phone profiles × he/en; two browser contexts for live updates). Test names start with `005 AC-x.y` (decision #54).

**Target Platform**: phones first (iOS Safari 17+, Android Chrome), installed or in the browser; computers through spec 006's frame

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-001: an item from a suggestion in one tap, a typed one in under 5 seconds.
- SC-002: a change on one phone shows on another within 3 seconds.
- A list of 200 items opens and scrolls smoothly on a phone.

**Constraints**:
- integer agorot (constitution III);
- "today" in the house's time zone;
- backward-compatible migrations;
- `main` releasable after every merge;
- free tiers (Realtime: 200 connections, 2 million messages a month).

**Scale/Scope**: 2–3 houses; per house a few lists, about 50 items a week, one or two trips a week. About 12 new screens, 4 new tables, 1 new component and 1 new variant.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to [shopping.md](../../docs/product/shopping.md) as amended by spec 005 (PR #88). One reading of the spec is flagged below (the carry-over question on the finish form). | Pass |
| II. Module boundaries | Everything is in `src/modules/shopping` and the `shopping` schema. Shopping calls finance's public functions (three new ones) and identity's; finance never imports shopping. The expense page builds the trip link from the source, in the app layer (R5). | Pass |
| III. Data safety | Every table goes through `enable_household_table`. Soft delete with "Undo" and "Deleted". Amounts in `bigint` agorot through spec 003's parser. "Today" from `todayIn`. Composite keys inside the house; locks and unique indexes for finishing twice and for adding the same name twice (R3, R4). | Pass |
| IV. Every acceptance criterion tested | All 42 criteria map to tests named `005 AC-x.y` and to quickstart steps. Isolation tests for every new table, plus a real Realtime test: only the house's members receive its messages (R13). | Pass |
| V. Simplicity and zero cost | No new package or service. Live updates send a two-id message and reuse the existing refresh, instead of keeping a copy of the list in the browser (R2). | Pass |
| VI. Mobile-first, Hebrew-first, one design system | One new component and one variant in `@/ui`, each in the gallery. Groups and suggested items translated through message keys. Start/end layout; e2e at phone size in both languages; the screens use spec 006's frame. | Pass |
| VII. Reviewable by a human | Small tasks into the phase branch, each with Claude's review and browser check (constitution 2.2.0 trial); you review the spec, this plan, `decisions-for-you.md` and the phase pull request. | Pass |
| VIII. Public repository, production-ready | The `shopping` switch hides every page, link and quick-add kind in production. Realtime's public access is turned off, so only private channels exist. Seed data is made up. No new secrets. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **The carry-over question is asked on the finish form, just before saving** (R4). The spec says Homi lists the unchecked items "when it is saved". Asking first lets the amounts, the store and the carry-over be saved as one change, so there's never a finished trip without its next list.
2. **History shows money's current amounts** (R5). If an expense from a trip is later changed or deleted in money, the trip shows the new amount, with "changed in money" or "deleted in money". This follows AC-5.3.
3. **The suggested items for the setup step** (about 40, in data-model.md): please check the list and the groups.
4. **Technical, for your information:**
   - **A Supabase setting:** live updates need Realtime's "Allow public access" turned off on both Supabase projects. It's a switch in each dashboard, done before the first live-update task is merged (owner actions).
   - **Sign-in cookies:** spec 001's documents say the sign-in cookies are "HTTP-only", meaning the page's scripts can't read them. In fact they can: that's how Supabase's sign-in library works, and live updates depend on it. Nothing changes in how sign-in works. This PR corrects the comment in the code, and research R2 explains it. Making the cookies HTTP-only would be a separate decision.
   - **"Cycle" is now "trip"** in the architecture's data model, to match the spec and the screens (R1).

## Project Structure

### Documentation (this feature)

```text
specs/005-shopping/
├── spec.md
├── plan.md                 # this file
├── research.md             # R1–R14
├── data-model.md           # shopping schema, Realtime, finance/identity/platform changes
├── quickstart.md           # validation scenarios
├── contracts/
│   ├── routes.md
│   └── shopping-module.md
├── checklists/requirements.md
├── decisions-for-you.md    # created on the phase branch (trial)
└── tasks.md                # first task on the phase branch (/speckit-tasks)
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/0014_shopping.sql       # schema, tables, rules, setup step, switch,
│                                      # Supermarket list for existing houses
├── migrations/0015_shopping_rules.sql # tighter rules (T002 review)
├── migrations/0016_shopping_realtime.sql # broadcast trigger, realtime.messages policy (T003)
│                                      # (config.toml has no public-channel setting locally)
└── tests/shopping.test.sql            # pgTAP: every rule in data-model.md

scripts/seed.ts (+ seed-shopping.ts)   # House A's lists and trips (R14)

src/
├── app/
│   ├── (app)/(shell)/shopping/        # lists, list, shop, finish, settings, history,
│   │                                  # trips, add, quick/new, lists/new
│   ├── (app)/(shell)/shopping/LiveRefresh.tsx   # joins the house channel (R2)
│   ├── (app)/(shell)/page.tsx         # going-shopping sign, checklist step
│   ├── (app)/(shell)/navigation.ts    # Shopping entry, "Shopping item" kind
│   ├── (app)/(shell)/money/expenses/[id]/   # "came from: shopping trip" link
│   ├── (app)/(shell)/money/settings/  # delete category: shopping.moveListsToCategory
│   ├── (app)/setup/shopping/          # the setup step
│   └── new-house/actions.ts           # shopping.setUpHouseShopping
├── lib/
│   ├── release.ts                     # FEATURES += "shopping"
│   └── supabase/browser.ts, server.ts # Realtime auth; corrected cookie comment
├── modules/shopping/
│   ├── index.ts                       # contract: contracts/shopping-module.md
│   ├── groups.ts, names.ts            # group order, name_key
│   ├── suggested-items.ts             # the setup step's list
│   ├── commands/, queries/
│   ├── errors.ts, schemas.ts
├── modules/finance/                   # createShoppingExpenses, listExpensesBySource,
│                                      # findDefaultCategory
├── modules/identity/                  # setup step "shopping"
└── ui/components/
    └── Checkbox (size="large"), ShoppingItemRow

messages/he.json, en.json              # screens, groups, suggested items

tests/
├── integration/shopping-*.test.ts, realtime.test.ts, isolation.test.ts (+ shopping)
└── e2e/shopping-*.spec.ts

docs/
├── architecture/data-model.md         # shopping section, change log (this PR)
├── architecture/architecture.md       # realtime section, change log (this PR)
└── architecture/decisions.md          # #68–#70 (this PR)
```

**Structure Decision**: unchanged from spec 001. This spec adds the `shopping` module (its first code), one component and one variant in `src/ui`, and a Realtime policy.

## Build order (input for `/speckit-tasks`)

During the trial, each step is one or more task pull requests into `005-shopping/phase`; you test the whole phase once (constitution 2.2.0). Steps 1–3 have no screens. Screens start at step 4, behind `shopping`.

1. **Tasks:** `tasks.md` and `decisions-for-you.md` on the phase branch.
2. **Database** (data-model.md, R1, R2, R6): migration 0014, pgTAP for every rule, regenerated types, the Supermarket list for existing houses, `setUpHouseShopping` in the new-house action, the three finance functions with tests. Then the **live-update proof**: the integration test that only House A's members receive House A's message (AC-8.2). If it fails, stop and ask before falling back (R2).
3. **Module basics and components** (R3, R12): name rules, groups, suggestions, add, change, remove and check, with integration tests; `Checkbox` large and `ShoppingItemRow` in the gallery.
4. **US1, the shared list:** `/shopping`, the list page, the add field, the item sheet, "Undo", `LiveRefresh`, quick add from "+", the menu entry, `shopping` in `FEATURES`, isolation tests.
5. **US2, shopping mode and finishing:** shopping mode, the finish form with carry-over, `finishTrip` with its parallel-finish test, the expense page's link back.
6. **US3, regular items and lists:** list settings, new list, reorder, delete and restore, Shopping settings; lists follow a deleted category (R6).
7. **US4 and US5, quick lists and history.**
8. **US6 and US7, going shopping and the setup step.**
9. **US8 sweep:** role and isolation tests over every command and table (SC-005, SC-006), the audit test, the production-mode test for the switch (AC-8.4), the seed's full House A data.
10. **The phase pull request** into `main`: you run the quickstart and fill in "What the checks missed".
11. **Release:** after merging, you turn on `shopping` when you're ready; release notes like money's.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including flagged points 1–3. | This PR |
| Before step 2's live-update proof merges | Turn off Realtime's "Allow public access" on both Supabase projects (homi-test and production). | I'll add the steps to the setup guide in that task |
| Any time | Answer the questions I ask in chat during the phase (only for what the trial says I must ask). | Constitution, "Trial: phase branches" |
| Step 10 | On the phase pull request: run the quickstart on two phones, read `decisions-for-you.md`, fill in "What the checks missed", merge. | quickstart.md |
| Step 11 | Turn on `shopping` in production. | release-switches runbook |

## Risks

| Risk | Mitigation |
| --- | --- |
| A house receives another house's live messages | The policy uses the same membership check as every table; Realtime's public access is off; a real subscription test with two houses and a signed-out client (R2, R13). |
| Private broadcasts don't work as documented locally or on the free plan | Proved in step 2 before any screen depends on them; the fallback is Postgres Changes under row-level security, decided with you (R2). |
| A trip is finished twice, or its expenses are created twice | Row lock, a trigger that refuses changes to a finished trip, and a parallel-finish integration test (R4). |
| A trip's expenses and history disagree | History reads money's current amounts, never a copy (R5). |
| A check in the store fails without the shopper noticing | The tick is undone and a toast says "Not saved", with "Try again" (R11). |
| A phone that slept shows an old list | It refreshes on wake, on coming back online and on rejoining the channel (R2). |
| Two adults add "milk" at the same moment | A unique index per trip; the second gets the existing item (R3). |
| The trial lets a defect through to `main` | You test the whole phase before it reaches `main`; the review and the browser check run on every task, and what they missed is recorded. |

## Complexity Tracking

No constitution violations. Nothing to justify.
