# Implementation Plan: Finance dashboard and monthly budgets

**Branch**: `009-finance-dashboard/plan` (planning); then each task or batch into `main` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/009-finance-dashboard/spec.md` (approved and merged 2026-12-18, PR #134). This plan takes the spec's "default assumed" points as accepted with that merge.

## Summary

Money gets a dashboard and monthly budgets. This spec adds:
- **an optional budget per category**, from a month on;
- **an alert to every adult** at 80% and 100% of a budget;
- **the dashboard** at the top of the money screen, in place of the month summary: the tiles, a pie by category, must vs. nice-to-have, budgets' progress bars, the 12-month trend, stores, tags and upcoming large bills, with estimates hatched;
- **a budget section on Today;**
- **more charts, added by you after the spec** (User Stories 9–12): each category against last month and the same month last year, a page per category over 12 months with its budget line, charts on a tag's page, and a year view.

**How:**

- **Two small tables in `finance`** (research R1, R2):
  - **budgets:** one row per category per month a budget started or changed; an empty amount means "no budget from this month on";
  - **alerts sent:** one row per category, month and threshold.
- **Alerts are checked inside the change that caused them** (R3). Every money command that can move spending ends with `checkBudgetAlerts`, in its own transaction:
  - it adds up this month's real spending;
  - it claims the thresholds reached, through a unique index, so they're never sent twice;
  - it queues one alert through spec 008's `enqueue`.

  An alert exists only if the change saved, and arrives within spec 008's minute. No new scheduled job.
- **The dashboard stores nothing** (R5). Spec 003's month summary is split, so the summary, the dashboard and its 12-month trend all come from one function, `monthTotals`. The dashboard and the expense list can't disagree.
- **The new charts reuse the same pieces** (R13–R16): the comparison, a category's page and the year view are all `monthTotals` over 12 or 13 months, and the tag page draws the figures spec 003 already works out. Every number on them equals the dashboard's for the same months (SC-009).
- **Charts are drawn by Homi itself** (R6): a pie, a split bar, progress bars, up-and-down bars and trend columns in plain SVG, in `@/ui`. Each has a hidden table with the same numbers for screen readers. No chart library.
- **Behind a new `dashboard` release switch** (R11). Until you turn it on, production keeps spec 003's month summary and sends no budget alerts.

Decisions and their reasons: [research.md](research.md). Tables: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/finance-module.md](contracts/finance-module.md). Manual tour: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: unchanged: Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr, next-intl 4, Tailwind 4 + shadcn/ui, Zod 4, `web-push`. **No new package** (charts are our own SVG, R6).

**Storage**: Supabase Postgres:
- `finance`: two new household tables (`budgets`, `budget_alerts_sent`);
- `notifications`: one new type;
- `platform`: one new release switch.

Migrations 0031 and 0032.

**Testing**: Vitest (unit, integration), pgTAP, Playwright (phone profiles × he/en, and desktop for the dashboard and Today), and a production-mode release-gate test. Test names start with `009 AC-x.y`.

**Target Platform**: as before: phones (installed app or browser) and computers, from 360 px wide.

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-002: the dashboard opens, and moves to another month, in under 1 second 9 times out of 10, for 3 years of data (one transaction of about 8 indexed queries, plus bills worked out in memory);
- SC-004: an alert within 1 minute (spec 008's sender).

**Constraints**:
- free tiers, and no new service or package;
- no secret in the repository;
- backward-compatible migrations;
- `main` releasable after every merge.

**Scale/Scope**: 2–3 houses, about 20 categories each, a few budget changes a month. The scope is:
- 3 new screens (Budgets, a category's page, the year) and 2 reworked ones (the money month, a tag's page), plus 1 Today section;
- 6 new `@/ui` components;
- 2 tables and 1 notification type.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.* (Constitution 3.0.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to finance.md ("Budgets", "Dashboard", "Tags"; the new charts added there by you in this PR), notifications.md (the budget alert row) and ui-ux.md (Today). This PR writes the spec's accepted defaults into finance.md, notifications.md and ui-ux.md, each with a change-log line. Points the spec leaves open are flagged below. | Pass |
| II. Module boundaries | Everything new is in `src/modules/finance` and its schema. Finance calls `notifications.enqueue` and `identity.listAdults` through their index files, inside its transaction, as spec 008's "bill waiting" does. Stores' trip counts come from finance's own expenses, so finance doesn't read shopping (R7). The one change in `notifications` is its own catalog and type list. | Pass |
| III. Data safety | Both tables are household tables with RLS, audit and soft-delete columns. Removing a budget writes "no budget from this month on" and deletes nothing (R1). Alert records are only added. Money is in agorot; the month and "this month" are in the house's time zone. | Pass |
| IV. Every acceptance criterion tested | All 65 criteria map to tests named `009 AC-x.y` and to quickstart steps. Isolation tests cover both tables. A callers test fails if a money command forgets the alert check. The release gate is checked in production mode. No real-phone check is needed: budget alerts reuse spec 008's delivery, which is already on the pre-production list. | Pass |
| V. Simplicity and zero cost | No package and no service. Charts are about 400 lines of SVG (decision #90). No scheduled job and no stored totals. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | `ProgressBar`, `PieChart`, `ShareBar`, `TrendChart`, `ComparisonBars` and `ChartTable` go in `@/ui` and the gallery. Every text is in he and en. Charts follow the reading direction. Tap targets are list rows, not thin slices. One column on phones, the spec 006 columns from 1024 px. | Pass |
| VII. Reviewable by a human | One task per pull request, or a batch when you call `/batch-tasks`. You test and merge each. | Pass |
| VIII. Public repository, production-ready | The `dashboard` switch keeps production exactly as it is now. The seed holds amounts and names only. Errors come back as translation keys. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **A future-dated expense alerts a little differently from the spec's edge case** (R3). Say an expense dated next month already puts a category past 80%. When next month begins, the alert goes out at the first saved change in that category, even a small one, not only one that itself crosses the line. Checking where spending *is* (instead of what each change *added*) keeps every money command simple and makes "set a budget below what's spent" alert by the same rule (AC-2.8).
2. **Removing a budget, then Undo** sets the old amount back from this month on (R1). The month ends up exactly as it was. The audit log keeps both steps.
3. **Store averages** (R7):
   - A trip counts in the month of its date.
   - A trip that cost ₪0 made no expense, so it isn't counted.
   - Refunds on a trip's expenses lower its store's average.
4. **Tags with ₪0** still appear on the dashboard, as long as they aren't archived (R8).
5. **The trend** shows income and expenses as two columns per month, with the estimated part of the expenses hatched on top, and what's left as a marker with its amount (R6). It isn't three lines: hatching a line can't show an estimate.
6. **The new charts' details** (R13–R16, all marked "default assumed" in the spec):
   - The comparison defaults to last month; "same month last year" is one tap away. It compares full totals, estimates included, as each month's dashboard shows them.
   - A category's page opens from its budget bar and from "Over time" beside the expense list's category filter; the pie's rows still filter the list.
   - Averages (category page, year) count only months with data, so a house in its fourth month isn't averaged over 12.
   - The year is a calendar year, opened from a "Year" link beside the month picker; money's section bar doesn't get a sixth tab.
7. **The old month summary stays in the code**, behind the switch, until you turn `dashboard` on. The release task then removes it (R11).
8. **Technical, for your information:**
   - **No new package:** our own chart components (decision #90).
   - **The architecture's sketch changes a little:** alerts are recorded per category, not per budget row, and a budget's amount can be empty for "no budget from here". docs/architecture/data-model.md is updated in this PR, with decisions #88–#90.

## Project Structure

### Documentation (this feature)

```text
specs/009-finance-dashboard/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R16
├── data-model.md              # budgets, budget_alerts_sent, the new type
├── quickstart.md              # the manual tour
├── contracts/
│   ├── routes.md
│   └── finance-module.md
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/0031_budgets.sql               # two tables, rules, the dashboard switch
├── migrations/0032_budget_alert_type.sql     # notifications.is_type gains budget_alert
└── tests/budgets.test.sql                    # pgTAP

scripts/seed-budgets.ts                       # House A's budgets, history, trips, tags, bills (R12)

src/
├── lib/release-switches.ts                   # FEATURES += "dashboard"
├── modules/finance/
│   ├── index.ts                              # contract: contracts/finance-module.md
│   ├── budget-alerts.ts (+ test, callers test)
│   ├── arithmetic/budgetMonth.ts, trend.ts, compareMonths.ts, yearTotals.ts  # pure rules, unit-tested
│   ├── commands/budgets.ts                   # setBudget, removeBudget
│   ├── commands/*                            # each spending command calls checkBudgetAlerts
│   └── queries/monthTotals.ts, getDashboard.ts, getBudgetProgress.ts, listBudgets.ts, tags.ts, getCategoryHistory.ts, getYear.ts
├── modules/notifications/
│   ├── rules/catalog.ts                      # budget_alert
│   └── messages.ts                           # its texts and values
├── ui/components/ProgressBar.tsx, PieChart.tsx, ShareBar.tsx, TrendChart.tsx, ComparisonBars.tsx, ChartTable.tsx
├── app/(app)/(shell)/
│   ├── money/page.tsx, money/dashboard/*      # the dashboard's parts, behind the switch
│   ├── money/categories/[id]/, money/year/    # a category over time, the year
│   ├── money/tags/[id]/page.tsx               # charts behind the switch
│   ├── money/settings/page.tsx, money/settings/budgets/  # Budgets
│   ├── page.tsx, TodayBudget.tsx              # Today's section
│   └── profile/notifications/                 # unchanged code: the type appears by its feature
└── app/dev/ui/page.tsx                        # the gallery: the new components

messages/he.json, en.json                     # money.dashboard.*, money.budgets.*, notifications.budget_alert

tests/
├── integration/budgets*.test.ts, dashboard.test.ts, isolation.test.ts (+ budgets)
└── e2e/money-dashboard.spec.ts, money-budgets.spec.ts, today.spec.ts, release-gate

docs/
├── product/finance.md, notifications.md, ui-ux.md   # this PR: the accepted defaults
├── architecture/data-model.md, decisions.md (#88–#90)  # this PR
└── architecture/ui-components.md             # with the chart task
```

**Structure Decision**: unchanged from spec 001. This spec adds to the `finance` module, one notification type, and five components in `src/ui`.

## Build order (input for `/speckit-tasks`)

Each step is one or more task pull requests into `main` (or a batch, when you call `/batch-tasks`). Screens start at step 3, behind `dashboard`.

1. **Database and rules** (data-model.md, R1, R2): migrations 0031 and 0032, pgTAP, regenerated types, `dashboard` in `FEATURES`; the pure rules (a month's budget, thresholds, percent) with unit tests; isolation tests for both tables.
2. **One set of numbers** (R5): `monthTotals`, with `getMonthSummary` moved onto it; spec 003's summary tests still pass unchanged. Then `getBudgetProgress`, `listTagTotals`, stores, upcoming and `getDashboard`, tested against hand-worked months (SC-003). Speed measurement page.
3. **Budgets settings, US1:** `setBudget`, `removeBudget`, `listBudgets`, `/money/settings/budgets`, the settings row, undo.
4. **Alerts, US2:** `checkBudgetAlerts`, the calls in every spending command and the callers test, the `budget_alert` type and texts, "Budget alerts" in personal settings.
5. **Chart components:** `ProgressBar`, `PieChart`, `ShareBar`, `TrendChart` (with the single-series and reference-line variants), `ComparisonBars`, `ChartTable` in `@/ui` and the gallery, with hatching, both directions and screen-reader tables.
6. **The dashboard, US3–US4:** the money page's top behind the switch: tiles, pie, must vs. nice, budgets, trend, the empty month, both widths.
7. **Stores, tags and upcoming, US5–US6.**
8. **Today, US7.**
9. **Compared with, US9:** `compareMonths`, the 13-month dashboard read, the comparison part and its switch.
10. **A category over time, US10:** `getCategoryHistory`, `/money/categories/[id]`, the links from budget bars and the list's filter.
11. **Tag charts, US11:** the tag page's charts behind the switch.
12. **The year, US12:** `getYear`, `/money/year`, the "Year" link.
13. **Seed, isolation and the switch, US8:** `seed-budgets.ts`, the full role and isolation sweep, the production-mode release gate, docs.
14. **Release:** you run the quickstart and turn on `dashboard` in production; then the old month summary is removed.

Steps 3–4 (budgets and alerts) and steps 5–7 (charts and dashboard) don't depend on each other once step 2 is in. Either can go first. Steps 9–12 need the chart components (step 5) and, except the tag charts, the dashboard (step 6).

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the amended spec (User Stories 9–12) and the plan, including flagged points 1–7. | This PR |
| Each task or batch | Run its "How to test" on the preview, then merge. | The pull request |
| Step 14 | Run the quickstart on a preview, then turn on `dashboard` in production. `notifications` must also be on for alerts to go out there. | quickstart.md, release-switches runbook |

Nothing needs keys, accounts or settings in Vercel or Supabase.

## Risks

| Risk | Mitigation |
| --- | --- |
| The dashboard and the expense list show different numbers | Both come from `monthTotals` (R5); spec 003's summary tests stay; integration tests compare hand-worked months with refunds, spread bills and estimates (SC-003). |
| A money command forgets to check alerts | The callers test fails when a command that writes month rows, refunds or budgets doesn't call `checkBudgetAlerts` (R3). |
| An alert is sent twice, or for a change that rolled back | The unique index claims each threshold once; the claim and the enqueue are inside the change's transaction. Tested with two changes at once and with a failing change. |
| The dashboard is slow with years of data | One transaction, indexed sums by month, bills in memory; the spec 006 speed measurement gets a dashboard page with 3 years of seeded data. |
| Charts read wrong in Hebrew, or are unreadable to a screen reader | Logical start/end, the trend's order tested in both directions, a hidden table under every chart (AC-3.9), and an end-to-end check of the table's numbers. |
| Production changes before you approve | The `dashboard` switch keeps the old summary and sends no alerts; the release-gate test runs in production mode. |
| Small budgets alert on estimates people can't control | Alerts count real spending only (owner's decision); estimates only show on the bar. |

## Complexity Tracking

No constitution violations. Nothing to justify.
