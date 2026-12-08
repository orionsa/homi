# Implementation Plan: Money

**Branch**: `003-money/plan` (planning); each task gets `003-money/<task-id>` | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-money/spec.md` (approved and merged 2026-12-08, PR #69)

## Summary

Move the household's monthly Google Sheet into Homi:
- expenses in a few seconds;
- a month summary to the agora;
- recurring bills that count as "expected" or "estimate" until an adult confirms them;
- income, recurring income added by a job;
- refunds that lower their expense's months;
- tags, the house's own categories and stores;
- a "Money basics" setup step.

**How:** a new `finance` module and schema, on spec 001's and spec 002's rules.

- **The arithmetic is checked three times.** Small pure functions decide every number: splitting over months, refund shares, bill periods, month totals. Each is tested exhaustively. The database then refuses to commit any expense whose months don't add up (research R2, R3).
- **Bills are worked out, not created ahead.** A period becomes a row only when it's paid, skipped or changed "just this one" (R5).
- **Income** is added by an hourly job, exactly once per month (R8).
- **Behind a new `finance` release switch.**

No new dependency and no new service.

Decisions and their reasons: [research.md](research.md). Tables and rules: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/finance-module.md](contracts/finance-module.md). Manual validation: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase): unchanged

**Primary Dependencies**: unchanged. Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr + supabase-js, next-intl 4, Tailwind 4 + shadcn/ui, Zod 4. No new packages. Splitting, rounding, months and search are our own small functions (R1, R2, R4, R11).

**Storage**: Supabase Postgres, new schema `finance` (14 household tables); small changes to `identity` and `platform`

**Testing**: Vitest (unit, integration), pgTAP (`npm run test:db`), Playwright (phone profiles × he/en). Test names start with `003 AC-x.y` (decision #54). Exhaustive unit tests for the arithmetic (R2, R3).

**Target Platform**: phones first (iOS Safari 17+, Android Chrome), installed or in the browser

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-001: quick add in under 5 seconds.
- The money screen for a month loads in under a second on 4G, with up to 300 expenses and 30 bills in the month.

**Constraints**:
- integer agorot everywhere, no floats (constitution III);
- months in the house's time zone (R4);
- backward-compatible migrations;
- `main` releasable after every merge;
- free tiers (the hourly job is one small request).

**Scale/Scope**: 2–3 houses; per house about 100 expenses and 20 bills a month. About 20 new screens, 14 new tables, 7 new UI components.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to [finance.md](../../docs/product/finance.md) as amended by spec 003. Three refinements are written into finance.md in this PR, with a change-log line, for the owner to confirm (flagged below). | Pass |
| II. Module boundaries | Everything is in `src/modules/finance` and the `finance` schema; finance uses only identity's public functions. Identity doesn't import finance: the remove and leave actions call both modules in one transaction (R9). The only identity changes are a unique constraint and one more setup step value (data-model.md). | Pass |
| III. Data safety | Every table goes through `enable_household_table`. Soft delete with "Undo" and "Deleted" (R10). Money in `bigint` agorot with one parser and one reader (R1). Dates as `date`, "today" from the house's time zone only (R4). The database checks every expense's months at commit (R3), and composite keys stop references into another house (R12). | Pass |
| IV. Every acceptance criterion tested | All 62 criteria map to tests named `003 AC-x.y` and to quickstart steps. Exhaustive tests for the arithmetic; isolation tests for every new table. | Pass |
| V. Simplicity and zero cost | No new package or service. Bill periods aren't stored ahead, so there's no second job (R5). | Pass |
| VI. Mobile-first, Hebrew-first, one design system | Seven new components in `@/ui`, each in the gallery. Default categories translated through message keys (R11). Start/end layout; e2e at phone size in both languages. | Pass |
| VII. Reviewable by a human | Build order below in small steps, one task per pull request. The arithmetic gets its own pull request with its rules in plain language and worked examples. | Pass |
| VIII. Public repository, production-ready | The `finance` release switch hides pages, links, the checklist step and the job in production. Seed amounts are made up. No new secrets. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Each is written into the docs in this PR; tell me if you want any of them otherwise.

1. **A bill's amount is per payment, also for spread bills** (R7). You set up electricity as "₪840 every 2 months", and the form shows "= ₪420 a month" as you type. The spec's story speaks of "an estimate of ₪420 a month": that's the same thing seen from the month. One amount field per bill keeps fixed and variable bills alike. *(finance.md, Recurring expenses)*
2. **Entering a real bill also updates the bill's amount from the next payment** (R7). After a ₪900 electricity bill, later estimates are ₪450 a month, as the spec says. In the history, this shows as the adult's own change to the bill's amount. *(finance.md)*
3. **Deleting an expense that a bill payment became puts that payment back on "Bills waiting for you"** (R10). So "Paid" tapped by mistake is undone by deleting the expense, and a bill is never silently lost. Restoring the expense marks the payment paid again. If it was paid again in the meantime, restoring is refused with a message. *(finance.md)*
4. **Technical, for your information:**
   - **No job creates bill periods.** Homi works them out from the bill whenever a screen needs them, so a changed bill is right at once (R5). architecture.md's job list changes accordingly.
   - **The income job runs hourly** (it adds nothing when nothing is missing), so new months' income appears within an hour of midnight Israel time (R8).

## Project Structure

### Documentation (this feature)

```text
specs/003-money/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R16
├── data-model.md        # finance schema, identity and platform changes, checks
├── quickstart.md        # validation scenarios
├── contracts/
│   ├── routes.md
│   └── finance-module.md
├── checklists/requirements.md
└── tasks.md             # next step (/speckit-tasks)
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/
│   ├── 0012_finance.sql               # schema, tables, composite keys, indexes,
│   │                                  # check_expense_months, add_default_categories
│   │                                  # (run for existing houses), identity unique +
│   │                                  # setup step, release switch row
│   └── 0013_finance_income_job.sql    # cron.schedule finance-income (with the job, US4)
└── tests/
    └── finance.test.sql               # pgTAP: every rule in data-model.md

scripts/
└── seed.ts                            # default categories; House A's month of money

src/
├── app/
│   ├── (app)/money/                   # month, expenses, refunds, income, bills, tags, settings
│   ├── (app)/setup/money/             # Money basics
│   ├── (app)/setup/members/           # → /setup/money when released
│   ├── (app)/page.tsx                 # + Money link, + Expense, cards, checklist step
│   ├── (app)/members/actions.ts       # remove: finance.endIncomeOf first (R9)
│   ├── (app)/profile/actions.ts       # leave: finance.endIncomeOf first (R9)
│   └── new-house/actions.ts           # finance.setUpHouseMoney after createHouse (R11)
├── lib/
│   ├── money.ts                       # parseShekels, toAgorot (R1)
│   ├── months.ts                      # todayIn, month arithmetic (R4)
│   ├── release.ts                     # FEATURES += "finance"
│   └── jobs/registry.ts               # + finance-income
├── modules/finance/
│   ├── index.ts                       # contract: contracts/finance-module.md
│   ├── arithmetic/                    # splitOverMonths, refundShares, billPeriods,
│   │                                  # summarizeMonth (pure, exhaustive tests)
│   ├── commands/, queries/            # one file per function
│   ├── errors.ts                      # FinanceError codes
│   └── schemas.ts
├── modules/identity/                  # setupStepSchema + "money"; checklist
└── ui/components/
    └── AmountInput, CategoryPicker, SegmentedControl, MonthSwitcher,
        Combobox, MoneyRow, SummaryTiles

messages/he.json, en.json              # new screens; default category names

tests/
├── integration/finance-*.test.ts, isolation.test.ts (+ finance tables), jobs.test.ts
└── e2e/money-*.spec.ts

docs/
├── architecture/data-model.md         # finance section, change log (this PR)
├── architecture/architecture.md       # jobs table, change log (this PR)
├── architecture/decisions.md          # #58–#61 (this PR)
└── product/finance.md                 # flagged points 1–3 (this PR)
```

**Structure Decision**: unchanged from spec 001. This spec adds the `finance` module (its first code), two shared helpers in `src/lib` and seven components in `src/ui`.

## Build order (input for `/speckit-tasks`)

Each step becomes one or more small pull requests. Screens start at step 5, behind `finance`. Steps 1–4 have no screens, so they're safe in production without the switch.

1. **Money and month helpers** (R1, R4): `src/lib/money.ts`, `src/lib/months.ts`, the lint rule against `getMonth` and friends in finance; unit tests at month and daylight-saving boundaries.
2. **Database** (data-model.md, R3, R11, R12): migration 0012, pgTAP for every rule (composite keys, the commit-time check, unique names, the periods index), regenerated types, seed categories. The new-house action calls `setUpHouseMoney`. Covers AC-7.1 and the database side of AC-9.1, 9.2.
3. **The arithmetic** (R2, R3, R5, R14): `splitOverMonths`, `refundShares`, `billPeriods`, `summarizeMonth`, with exhaustive and table tests. The pull request explains each rule with worked examples, so you can check the rules without reading code.
4. **UI components** (R15): the seven components, each in the gallery with tests.
5. **US1, expenses:**
   - quick add, the month's list, the expense page, delete with "Undo", the "Deleted" list (expenses first);
   - the home screen's "Money" link and "+ Expense";
   - `finance` in `FEATURES`;
   - isolation tests for expenses.
6. **US2, month summary:** totals, by category, must vs. nice-to-have; the seeded month of money for House A, with its hand-worked totals test (SC-002).
7. **US3, recurring bills,** in two pull requests:
   - **(a)** setting up a bill, the bills list, expected and estimate in the summary, the waiting card, "Paid" and "Enter amount";
   - **(b)** "just this one" and "from now on" (bills and expenses from bills, AC-1.8), skip, stop, delete and restore, past first dates.
8. **US4, income,** in two pull requests:
   - **(a)** recurring and one-off income, the screens, `addDueIncome`, the `finance-income` job and its cron migration;
   - **(b)** removal and leaving (`endIncomeOf` in both actions), the "Choose a new payer" card.
9. **US5, refunds:** refund screens, the limit, refund shares in totals.
10. **US6, tags:** picker, tag page, rename, archive, delete.
11. **US7, categories and stores:** settings screens, reorder, hide, delete with move.
12. **US8, Money basics:** `/setup/money`, the checklist step, the new-house flow.
13. **US9 sweep:**
    - role and isolation tests over every finance command and table (SC-005, SC-006);
    - the audit test across every change kind, the job's included (AC-9.4);
    - the production-mode test that `finance` off hides everything (AC-9.5).
14. **Release:** you run the quickstart on a phone and turn on `finance`; release notes like spec 002's.

**Extra checks on every money pull request** (agreed for money, next-phase plan): an independent review agent and a browser click-through before I ask you to test. Each pull request notes what they found. What you still catch afterwards shows whether the next feature can run with less of your time.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including flagged points 1–3. | This PR |
| Step 3 | Read the arithmetic pull request's worked examples: they are the rules your money follows. | That PR |
| Every PR | Run its "How to test" on the preview and tick the boxes. | PR template |
| Step 5 onward | Review the Hebrew text of each new screen, including the default category names. | — |
| Step 14 | Run the quickstart on a phone; turn on `finance`. | quickstart.md, release-switches runbook |

## Risks

| Risk | Mitigation |
| --- | --- |
| A rounding or splitting bug makes a month wrong by a few agorot | One pure function per rule, exhaustive tests, and the database's commit-time check refuses any expense whose months don't add up (R2, R3). |
| A month boundary in the wrong time zone (an expense at 00:30 lands in the previous month) | Dates are `date` in the house's calendar. "Today" comes from one function with the house's zone, tested at midnight and across daylight-saving changes; a lint rule bans the risky date methods (R4). |
| Two adults confirm the same bill at once | Bill row lock plus a unique index; the second sees "already paid" (R6). |
| The job adds income twice, or misses a month | A unique index per income and month (deleted rows included); every run fills all gaps; integration tests run it twice and after a gap (R8, SC-004). |
| A removal path forgets to end income | A test checks every caller of `removeMember`/`leaveHouse` also calls `endIncomeOf`; the job skips removed members anyway (R9). |
| A row points into another house | Composite keys on `(house_id, id)`, checked by pgTAP (R12). |
| Bill periods worked out on every read get slow | Tens of bills, a few periods a year each; the summary loads only the house's bills and their stored periods. Measured against the performance goal on the seeded month. |
| Estimates confuse ("is this real?") | Every estimated or expected amount carries its chip; the month says "includes estimates" (FR-009). |

## Complexity Tracking

No constitution violations. Nothing to justify.
