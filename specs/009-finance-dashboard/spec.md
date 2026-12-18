# Feature Specification: Finance dashboard and monthly budgets

**Feature Branch**: `009-finance-dashboard/spec`

**Created**: 2026-12-18

**Status**: Approved and merged 2026-12-18 (PR #134); planned in [plan.md](plan.md)

**Input**: User description: "Spec 009: Finance dashboard and monthly budgets (Phase 1, milestone 3), as described in docs/product/finance.md (sections "Budgets" and "Dashboard", plus the rules they rely on: estimates marked as estimates, refunds counted in the expense's month, lists and dashboard using what an expense finally cost). An optional monthly budget per category; all adults get an alert at 80% and 100% of a budget, using the notifications built in spec 008. The dashboard per finance.md, including the progress bar per category for budgets. Builds on spec 003 (money) and spec 008 (notifications); fits the spec 006 app frame. Behind a release switch." Owner decision 2026-12-18: spec 009 is the dashboard and budgets, the first part of milestone 3.

**Sources**: [finance.md](../../docs/product/finance.md#budgets) (budgets, dashboard, refunds, estimates, tags, stores), [notifications.md](../../docs/product/notifications.md#catalog) (budget alert row), [houses-and-members.md](../../docs/product/houses-and-members.md#roles) (who gets budget alerts, who changes settings), [ui-ux.md](../../docs/product/ui-ux.md#today-screen) (Today, "spending against budget"), [shopping.md](../../docs/product/shopping.md) (trips and stores), [privacy.md](../../docs/product/privacy.md), [00-overview.md](../../docs/product/00-overview.md#phases), [data-model.md](../../docs/architecture/data-model.md#finance) (`budgets`, `budget_alerts_sent`, `expense_months`), [ui-components.md](../../docs/architecture/ui-components.md) (`ProgressBar` with hatched estimates; charts in milestone 3), [spec 003](../003-money/spec.md), [spec 005](../005-shopping/spec.md), [spec 006](../006-app-shell/spec.md), [spec 008](../008-notifications-today/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Money (spec 003) replaced the monthly Google Sheet's totals: income, expenses, what's left, each category's total and must vs. nice-to-have. What the Sheet never did well, and what the household still works out in their heads, is **"are we on track this month?"** and **"where is the money going over time?"**. This spec adds:

- an optional **monthly budget per category**, with a **progress bar** for each;
- a **budget alert** to all adults at **80% and 100%** of a budget, through the notifications of spec 008;
- the **finance dashboard**, one screen per month with a month picker: income vs. expenses and what's left, spending by category (pie chart), must vs. nice-to-have, the 12-month trend, budgets, stores, tags and upcoming large expenses;
- **estimated amounts drawn differently** (hatched) everywhere on the dashboard, so a month with estimates is easy to spot;
- **this month's spending against budget on Today**, which spec 008 left for budgets;
- **more charts and comparisons** (owner's addition, 2026-12-18): each category this month against last month and the same month last year; one category over 12 months; charts on a tag's page; and a year view.

**Actors**

- **Adult**: an admin or adult member. Both see the dashboard, set budgets and get budget alerts ([roles](../../docs/product/houses-and-members.md#roles)).
- **Kid**: no login in phase 1; sees nothing of money and gets no alerts.
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link.

## Clarifications

### Session 2026-12-18

- Q: Which part of milestone 3 is spec 009? → A: The finance dashboard and monthly budgets.
- Q: Where does the dashboard live? → A: It replaces spec 003's month summary at the top of the money screen; the expense list stays under it. (AC-3.1)
- Q: Do expected bills and estimates count toward the 80% and 100% alerts? → A: No, alerts use real spending only; the progress bar still shows expected and estimated amounts, hatched. (AC-2.6)
- Q: What is an "upcoming large expense"? → A: Every payment of a yearly or every-2-months bill in the next 3 months. (AC-6.1)
- Q (after the spec was merged, with the plan): Should finance have more graphics? → A: Yes, in this spec: comparing months, one category over time, charts on tag pages, and a year view (User Stories 9–12).

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Setting a monthly budget (Priority: P1)

An adult opens money settings → Budgets. They see every category that isn't hidden, each with "No budget". They set Supermarket / Superpharm to ₪3,500 and Food out to ₪800. From this month on, both categories have a budget; past months keep having none. In March they raise Food out to ₪1,000 "from this month on"; January and February still show ₪800.

**Why this priority**: Without budgets there are no progress bars and no alerts; it's the smallest piece that's useful on its own.

**Independent Test**: On a preview link, set two budgets, change one from a later month, remove one, and check the budgets list and each month's budget amount.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult in money settings, **When** they open Budgets, **Then** they see the house's categories in the house's order, hidden ones left out, each with its budget for the current month or "No budget".
2. **AC-1.2** — **Given** a category, **When** an adult sets a monthly amount in shekels (more than ₪0, to the agora) and saves, **Then** the category has that budget from the current month on, and months before it have none.
3. **AC-1.3** — **Given** a category with a budget, **When** an adult changes the amount, **Then** the new amount applies from the current month on, and earlier months keep the amount they had. *(changes apply from the current month, never to past months: default assumed; confirm or change)*
4. **AC-1.4** — **Given** a category with a budget, **When** an adult removes the budget, **Then** it has no budget from the current month on; earlier months keep theirs, and the removal can be undone like other money deletions (spec 003). *(default assumed; confirm or change)*
5. **AC-1.5** — **Given** a hidden category with a budget, **When** budgets are shown, **Then** its budget keeps counting (its progress bar and alerts continue) until an adult removes it; Budgets lists it under "Hidden categories with a budget". *(default assumed; confirm or change)*
6. **AC-1.6** — **Given** the setup checklist or money setup (spec 003, User Story 8), **When** it is shown, **Then** nothing about budgets is added to it; budgets stay optional. *(default assumed; confirm or change)*

---

### User Story 2 - Budget alerts at 80% and 100% (Priority: P1)

The house's Food out budget is ₪800. On the 19th, an adult adds a ₪95 Wolt order that brings the month to ₪655 (82%). Both adults get "Food out is at 82% of its ₪800 budget"; the one who added the order gets it too, since the alert is about the budget, not their action. On the 27th the month reaches ₪810: both get "Food out is over budget: ₪810 of ₪800". Tapping either opens the dashboard on this month.

**Why this priority**: The alert is the half of budgets that works without anyone opening the app ([notifications.md](../../docs/product/notifications.md#catalog)).

**Independent Test**: On a preview link, set a small budget, add expenses that cross 80% and then 100%, and see one notification for each in both adults' lists; add more and see no third; refund below 80% and cross again, and see no new one that month.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a category with a budget in the current month, **When** a saved change (a new or edited expense, a deleted or restored expense, a refund, a bill marked "Paid" or given its real amount) makes the category's spending that month reach 80% of its budget, **Then** every adult of the house gets a "Budget at 80%" notification with the category, the percentage and the budget, opening the dashboard on that month.
2. **AC-2.2** — **Given** the same, **When** spending reaches 100%, **Then** every adult gets a "Budget at 100%" notification ("over budget" when it's above 100%), with the spending and the budget.
3. **AC-2.3** — **Given** a change that takes a category from under 80% straight to 100% or more, **When** alerts are sent, **Then** only the 100% alert is sent. *(default assumed; confirm or change)*
4. **AC-2.4** — **Given** an alert already sent for a category, month and threshold, **When** spending drops below it (a refund, a deletion) and crosses it again in the same month, **Then** no second alert is sent for that threshold that month ([data-model.md](../../docs/architecture/data-model.md#finance): `budget_alerts_sent`). *(once per threshold per month, even after dropping back: default assumed; confirm or change)*
5. **AC-2.5** — **Given** an adult who caused the crossing, **When** the alert is sent, **Then** they get it too: the budget alert is about the house's budget, not a notification about their own action ([notifications.md](../../docs/product/notifications.md#catalog) rule "never about your own action"). *(default assumed; confirm or change)*
6. **AC-2.6** — **Given** spending counted toward a budget, **When** the percentage is worked out, **Then** it uses what each expense finally cost (paid minus refunds) in the months it counts in, as spec 003's totals do, counting only real spending: expected fixed bills and estimates of variable bills don't count toward the alerts until they become real expenses ("Paid", or the real amount entered). The progress bar still shows them, hatched (AC-4.2), so a bar can be past 80% from estimates without an alert.
7. **AC-2.7** — **Given** a change to a past month (an expense dated last month, a refund on a February expense), **When** it crosses a threshold in that past month, **Then** no alert is sent; alerts are only for the current month in the house time zone, and the dashboard shows the past month's bar as it now is. *(default assumed; confirm or change)*
8. **AC-2.8** — **Given** a budget raised or added in the middle of a month, **When** the month's spending is already past 80% or 100% of the new amount, **Then** the threshold that's already passed alerts at once, unless it was already sent for that category this month. *(default assumed; confirm or change)*
9. **AC-2.9** — **Given** spec 008's preferences and quiet hours, **When** a budget alert is sent, **Then** it follows them like any other notification: it can be turned off per person (still in the list), waits for quiet hours, and appears in personal settings as "Budget alerts" only while this feature is released.

---

### User Story 3 - The dashboard: the month at a glance (Priority: P1)

An adult opens money. The dashboard at the top is on the current month: income ₪24,000, expenses ₪19,350 of which ₪1,240 estimated, ₪4,650 left. Beside it, a pie chart of spending by category, the must vs. nice-to-have split (78% / 22%), and the trend of the last 12 months as income, expenses and what's left. The electricity estimate is hatched in the pie, in the expenses total and in this month's column of the trend. They pick last November with the month picker and everything follows.

**Why this priority**: The dashboard is what the household looks at; it's the reason for this spec.

**Independent Test**: On a preview link with seeded House A, open the dashboard on months whose totals are known, compare every number with spec 003's month summary and with figures worked out by hand, and check the hatched estimates.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an adult, **When** they open the dashboard, **Then** it shows the current month in the house time zone, with a month picker that moves to earlier and later months. The dashboard is the top of the money screen: it replaces spec 003's month summary there, and the month's expense list stays under it, following the same month picker. On computers (1024 px and wider) the dashboard uses the width beside or above the list, as the month summary did (spec 006).
2. **AC-3.2** — **Given** a month, **When** the dashboard shows it, **Then** income, expenses and what's left (income minus expenses) are the same amounts, to the agora, as spec 003's month totals for that month (AC-2.1–AC-2.3 of spec 003), including expected bills and estimates, with how much is estimated or expected.
3. **AC-3.3** — **Given** a month with spending, **When** the dashboard shows it, **Then** a pie chart shows spending by category, each slice in the category's colour, with its amount and share; the slices add up exactly to the month's expenses, and tapping a slice opens that month's expense list filtered to the category (as spec 003 AC-2.4).
4. **AC-3.4** — **Given** a month, **When** the dashboard shows it, **Then** it shows the must and nice-to-have totals and their share of the month's spending, adding up to the month's expenses.
5. **AC-3.5** — **Given** a month, **When** the dashboard shows it, **Then** the trend shows income, expenses and what's left for that month and the 11 months before it; months before the house's first data show nothing rather than zero. *(the 12 months end at the picked month: default assumed; confirm or change)*
6. **AC-3.6** — **Given** any amount on the dashboard that includes expected or estimated money, **When** it is drawn, **Then** that part is drawn hatched (in the pie, the bars, the trend and the budget bars) and labelled as estimated, so a month with estimates is easy to spot ([finance.md](../../docs/product/finance.md#dashboard)).
7. **AC-3.7** — **Given** a month with no income and no spending, **When** the dashboard shows it, **Then** it says there's nothing in this month yet, and offers adding an expense (quick add, spec 006).
8. **AC-3.8** — **Given** a refund that arrives in April for a February expense, **When** the dashboard shows February and April, **Then** February's spending, category slice and budget bar are lower by the refund, and April's are unchanged ([finance.md](../../docs/product/finance.md#refunds)).
9. **AC-3.9** — **Given** a chart, **When** it is shown, **Then** every number in it is also readable as text (a screen reader, or someone who can't tell the colours apart gets the same amounts), in Hebrew and English with the app's number and month formats.

---

### User Story 4 - Budgets on the dashboard (Priority: P1)

Under the charts, Budgets shows one bar per category with a budget: Supermarket ₪2,100 of ₪3,500 (60%), Food out ₪810 of ₪800 (over by ₪10), Bills ₪420 of ₪600 with the ₪420 electricity estimate hatched.

**Why this priority**: The progress bar is the everyday view of a budget; the alerts only say when a line was crossed.

**Independent Test**: On a preview link, compare each bar's amount and percentage with the category's total for the month, with an estimate hatched and a category over budget.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** a month with budgets, **When** the dashboard shows it, **Then** Budgets shows each category with a budget that month: spent, budget, percentage, and what's left or how much it's over, largest percentage first. *(order: default assumed; confirm or change)*
2. **AC-4.2** — **Given** a category's bar, **When** it is drawn, **Then** its spent amount equals that category's total for the month on the dashboard and in spec 003's "By category"; the expected or estimated part is hatched.
3. **AC-4.3** — **Given** a bar at 80% or more, and over 100%, **When** it is drawn, **Then** it is shown in a warning tone at 80% and an over-budget tone above 100%, with the words "Over budget" (not by colour alone).
4. **AC-4.4** — **Given** the total of the month's budgets, **When** Budgets is shown, **Then** it also shows the month's spending in budgeted categories against the sum of their budgets. *(default assumed; confirm or change)*
5. **AC-4.5** — **Given** a month with no budgets, **When** the dashboard shows it, **Then** Budgets says no budgets are set and links to money settings → Budgets.
6. **AC-4.6** — **Given** a past month, **When** its bars are shown, **Then** they use the budget amounts that applied in that month (AC-1.3).

---

### User Story 5 - Stores and tags on the dashboard (Priority: P2)

The dashboard's Stores part shows Shufersal ₪1,820 over 4 trips (₪455 a trip) and Rami Levy ₪610 over 1 trip. Tags shows "Greece 2026: ₪14,300" and "Renovation: ₪38,900", each opening its tag's page.

**Why this priority**: Useful answers ("which store do we spend most at?", "what did the trip cost?"), but the month's picture works without them.

**Independent Test**: On a preview link with seeded shopping trips and tags, compare the store amounts, trip counts and averages with the month's expenses, and each tag tile with its tag page's total.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** a month with expenses that have a store, **When** the dashboard shows it, **Then** Stores lists each store with its spending that month (what it finally cost), largest first.
2. **AC-5.2** — **Given** shopping trips finished that month (spec 005), **When** Stores is shown, **Then** each store also shows how many trips ended there and the average spend per trip (the store's trip expenses divided by its trips); expenses with a store that didn't come from a trip count in the store's spending but not in its average. *(default assumed; confirm or change)*
3. **AC-5.3** — **Given** the house's tags, **When** the dashboard is shown, **Then** Tags shows each tag that isn't archived with its total (what it finally cost, across all months), opening the tag's page (spec 003 User Story 6); tag totals are never added together. *(all-time totals, not the picked month: default assumed; confirm or change)*
4. **AC-5.4** — **Given** no store spending in the month, or no tags that aren't archived, **When** the dashboard is shown, **Then** that part is hidden.

---

### User Story 6 - Upcoming large expenses (Priority: P2)

In January the dashboard shows "Coming up: Car insurance, about ₪4,200, expected in March" and "City tax, ₪1,950, expected in February", so the household isn't surprised.

**Why this priority**: It's how a household plans around yearly and bimonthly bills, but every amount it shows is already in the months it belongs to.

**Independent Test**: On a preview link with seeded yearly and every-2-months bills, check which are listed, their amounts ("about" for estimates) and months.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** the house's recurring bills, **When** the dashboard shows the current month, **Then** "Upcoming large expenses" lists the large payments expected after this month, each with its name, its amount per payment ("about" for a variable bill's estimate), and the month it's expected. "Large" means every payment of a yearly or every-2-months bill expected in the next 3 months after the current one, soonest first; monthly bills are never listed. With none, the part is hidden.
2. **AC-6.2** — **Given** a bill that ends before its next payment, or a skipped payment (spec 003), **When** the list is made, **Then** that payment isn't listed.
3. **AC-6.3** — **Given** a past month picked in the month picker, **When** the dashboard shows it, **Then** "Upcoming large expenses" is hidden; it only describes the future from today. *(default assumed; confirm or change)*
4. **AC-6.4** — **Given** a listed payment, **When** an adult taps it, **Then** its bill opens (spec 003).

---

### User Story 7 - Spending against budget on Today (Priority: P3)

Today shows "This month: ₪6,430 of ₪9,300 budgeted (69%)" and, under it, "Food out: ₪810 of ₪800, over budget", opening the dashboard.

**Why this priority**: ui-ux.md and spec 008 left this part of Today for budgets; it's small and the dashboard covers the same ground.

**Independent Test**: On a preview link, with budgets set and one category over 80%, check Today's section against the dashboard; remove all budgets and see it hidden.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** the current month has budgets, **When** an adult opens Today, **Then** it shows the month's spending in budgeted categories against the sum of their budgets, and each category at 80% or more of its budget, opening the dashboard. *(what this section shows: default assumed; confirm or change)*
2. **AC-7.2** — **Given** no budgets this month, **When** Today is shown, **Then** this section is hidden (spec 008 AC-8.7).
3. **AC-7.3** — **Given** Today's order (spec 008 AC-8.8), **When** this section is shown, **Then** it comes right after the bills section (money together), in the second column from 1024 px. *(default assumed; confirm or change)*

---

### User Story 8 - Only the house's adults see its budgets and dashboard (Priority: P1)

Budgets, the dashboard and budget alerts are the house's money: only its adults see them.

**Why this priority**: House isolation is a constitution rule (III); money is visible only to adults (houses-and-members.md).

**Independent Test**: Automated isolation and role tests; on a preview link, House B's adult sees nothing of House A's budgets or dashboard.

**Acceptance Scenarios**:

1. **AC-8.1** — **Given** a house's budgets and budget alerts sent, **When** anyone who isn't an adult of that house tries to read or change them, **Then** it is refused, checked by the app and by the database.
2. **AC-8.2** — **Given** the dashboard, **When** it is worked out, **Then** it uses only its own house's data, and a person can only open it for their own house.
3. **AC-8.3** — **Given** any change to a budget, **When** it is saved, **Then** it is in the house's audit log with who changed what, and budgets are soft-deleted, never removed for good (except by account or house erasure rules already in place).
4. **AC-8.4** — **Given** a budget alert, **When** it is sent to a phone, **Then** it carries only the category name, the percentage and the amounts, nothing else of the house (spec 008 AC-7.2).
5. **AC-8.5** — **Given** production with the `dashboard` release switch off, **When** anyone uses Homi, **Then** there's no dashboard, no category pages, no year view, no charts on tag pages (spec 003's lists stay), no Budgets in money settings, no budget alerts, no "Budget alerts" in personal settings and no budget section on Today; on previews and locally the switch is on. The dashboard also needs the `finance` switch, and budget alerts the `notifications` switch.

---

### User Story 9 - Comparing months (Priority: P2)

On the December dashboard, "Compared with November" shows each category's change: Food out +₪240 (+35%), Supermarket −₪180 (−5%), Gifts new (₪600, nothing in November). A switch changes the comparison to December last year.

**Why this priority**: "Are we spending more than usual?" is the question after "are we on budget?", and the household now answers it by flipping between months.

**Independent Test**: On a preview link with seeded House A, compare the picked month with the previous month and with the same month last year, and check every change against the two months' category totals.

**Acceptance Scenarios**:

1. **AC-9.1** — **Given** a picked month, **When** the dashboard shows it, **Then** "Compared with" shows the month's expenses and each category's total next to the same figures for the previous month, with the change in shekels and in percent, as a bar going up or down from zero per category. The categories are those with spending in either month, largest change in shekels first (up or down). *(order: default assumed; confirm or change)*
2. **AC-9.2** — **Given** the comparison, **When** an adult switches it to "Same month last year", **Then** the same figures are shown against the month 12 months earlier. *(previous month by default: default assumed; confirm or change)*
3. **AC-9.3** — **Given** a category with nothing in the compared month, **When** its change is shown, **Then** it says "new" instead of a percent; with nothing in the picked month, it shows the full decrease (−100%).
4. **AC-9.4** — **Given** a compared month before the house's first month with data, **When** the comparison is shown, **Then** it says there's nothing to compare with, instead of showing everything as new.
5. **AC-9.5** — **Given** either month includes expected or estimated amounts, **When** the comparison is shown, **Then** the figures are the months' full totals (as on the dashboard), and a note says which month includes estimates. *(full totals, not real spending only: default assumed; confirm or change)*
6. **AC-9.6** — **Given** the comparison, **When** it's shown, **Then** every figure in it equals the two months' own dashboard figures, to the agora, and is readable as text (AC-3.9).

---

### User Story 10 - One category over time (Priority: P2)

From the Food out budget bar, an adult opens Food out's page: its last 12 months as columns, ₪640 to ₪910, with the budget drawn as a line (₪800 until September, ₪1,000 since), its monthly average ₪760 and its 12-month total.

**Why this priority**: It answers "is this category creeping up?" and "is the budget realistic?", which one month can't.

**Independent Test**: On a preview link, open a category's page for a month, and check each column against that month's category total and the budget line against the budget that applied each month.

**Acceptance Scenarios**:

1. **AC-10.1** — **Given** a category and a month, **When** an adult opens the category's page, **Then** it shows the category's total for each of the 12 months ending with that month (months before the house's first data empty, as AC-3.5), with expected or estimated parts hatched (AC-3.6).
2. **AC-10.2** — **Given** the category had a budget in some of those months, **When** the page is shown, **Then** the budget that applied in each month is drawn as a line over the columns, and months over budget are marked in words as well as colour (AC-4.3).
3. **AC-10.3** — **Given** the 12 months, **When** the page is shown, **Then** it shows their total and the monthly average over the months that have data. *(average over months with data: default assumed; confirm or change)*
4. **AC-10.4** — **Given** the dashboard, **When** an adult taps a category's budget bar, or "Over time" next to the category filter of the expense list, **Then** the category's page opens on the picked month; tapping a column opens that month's expense list filtered to the category. *(where it's opened from: default assumed; confirm or change)*
5. **AC-10.5** — **Given** a hidden category, **When** its page is opened, **Then** it works the same; a deleted category's page is "not found".

---

### User Story 11 - Charts on a tag's page (Priority: P3)

The "Greece 2026" page shows a pie of what the trip cost by category (Leisure, Food out, Transport), its spending by month as columns (March to July), and its must vs. nice-to-have split, above the list of its expenses.

**Why this priority**: The tag page already has every number (spec 003); charts make a trip or a project readable at a glance.

**Independent Test**: On a preview link, open a seeded tag and check that the pie, the columns and the split show the same amounts as the page's lists.

**Acceptance Scenarios**:

1. **AC-11.1** — **Given** a tag with expenses, **When** its page is opened, **Then** its split by category is a pie chart (AC-3.3's chart, each slice opening the tag's expenses in that category), its split by month is columns from its first to its last month with spending, and must vs. nice-to-have is the dashboard's split bar.
2. **AC-11.2** — **Given** those charts, **When** they're shown, **Then** their amounts are exactly spec 003's tag figures (AC-6.3), readable as text (AC-3.9); tags never include expected bills (a bill doesn't pass tags on), so nothing is hatched.
3. **AC-11.3** — **Given** a tag with no expenses, **When** its page is opened, **Then** no charts are shown, as now.

---

### User Story 12 - The year at a glance (Priority: P2)

In January the household opens the year view for last year: income ₪288,000, expenses ₪251,400, saved ₪36,600; the twelve months side by side; and each category's year total and monthly average, largest first.

**Why this priority**: The Google Sheet's yearly tab is the one thing the dashboard's single month doesn't replace.

**Independent Test**: On a preview link with 14 months of seeded data, open this year and last year, and check the totals against the sum of the twelve months' dashboard figures.

**Acceptance Scenarios**:

1. **AC-12.1** — **Given** an adult, **When** they open the year view, **Then** it shows a calendar year (January to December in the house time zone; this year by default) with a year picker, reached from a "Year" link on the dashboard. *(calendar year, and the link's place: default assumed; confirm or change)*
2. **AC-12.2** — **Given** a year, **When** it's shown, **Then** it shows the year's income, expenses and what's left (saved), each the exact sum of its months' figures on the dashboard, with how much is estimated or expected.
3. **AC-12.3** — **Given** a year, **When** it's shown, **Then** its twelve months are drawn side by side as income and expenses with what's left (the trend's chart, AC-3.5), months before the house's first data and months still ahead without data empty; tapping a month opens the dashboard on it.
4. **AC-12.4** — **Given** a year, **When** it's shown, **Then** each category with spending shows its year total and its monthly average over the year's months that have data so far, largest total first, each opening the category's page (User Story 10) on the year's last month with data. *(average over months with data: default assumed; confirm or change)*
5. **AC-12.5** — **Given** a year, **When** it's shown, **Then** must vs. nice-to-have for the year is shown as on the dashboard (AC-3.4), and every figure is readable as text (AC-3.9).

---

### Edge Cases

- **A category moved or merged** (its expenses moved to another category, spec 003): the spending counts toward the budget of the category the expenses are in now; alerts already sent stay sent.
- **An expense's category changed after an alert**: the old category's bar drops, the new one's rises and may alert; the old alert isn't taken back.
- **A spread bill** (electricity across January–February): each month's share counts toward that month's budget, as in spec 003's totals.
- **A future-dated expense**: counts toward its future month's bar; no alert until that month is the current month, and then only if a later change crosses a threshold. *(default assumed; confirm or change)*
- **The month turns over**: a new month starts with no alerts sent; expected bills alone never alert (AC-2.6), so nothing is sent on the 1st.
- **An expected bill marked "Paid"**: it becomes real spending and may cross a threshold and alert then.
- **A budget of ₪1**: any spending sends both alerts as one 100% alert (AC-2.3).
- **A deleted expense restored** (spec 003): counts again and may alert.
- **A house in its first month**: the trend shows only the months with data; earlier months are empty, not ₪0.
- **A removed member**: they get no more budget alerts; their past expenses keep counting.
- **The `notifications` switch is off but `dashboard` is on**: budgets and bars work; no alerts are sent or recorded.
- **Summer time changes and month edges**: the month is the calendar month in the house time zone (Asia/Jerusalem).
- **A very large house of data** (several years of expenses): the dashboard still opens within the speed targets (SC-002).

## Requirements *(mandatory)*

### Functional Requirements

**Budgets**

- **FR-001**: Adults MUST be able to set, change and remove an optional monthly budget for each category in money settings; a change applies from the current month on, and past months keep the budget they had.
- **FR-002**: A budget MUST count spending the same way spec 003's month totals do: what each expense finally cost in the months it counts in, refunds in their expense's months, a spread bill's share per month, with expected and estimated amounts shown on the bar but not counted toward alerts (AC-2.6).

**Budget alerts**

- **FR-003**: When a saved change brings a category's current-month spending to 80% or to 100% of its budget, every adult of the house MUST get the matching budget alert, opening the dashboard on that month.
- **FR-004**: Each budget, month and threshold MUST alert at most once; a jump past both thresholds MUST send only the 100% alert.
- **FR-005**: Budget alerts MUST go through spec 008's notifications (in-app list, phone, preferences, quiet hours), as a new notification type "Budget alerts".

**Dashboard**

- **FR-006**: The dashboard MUST replace spec 003's month summary at the top of the money screen, show one month at a time starting on the current month, and share the month picker with the expense list under it.
- **FR-007**: For the picked month it MUST show: income, expenses and what's left; spending by category as a pie chart; must vs. nice-to-have; the trend of income, expenses and what's left over the 12 months ending with it; a progress bar per budgeted category; spending per store and average per trip; the total of each tag that isn't archived; and, for the current month, upcoming large expenses (payments of yearly and every-2-months bills in the next 3 months).
- **FR-008**: Every amount on the dashboard MUST match spec 003's totals to the agora, and expected or estimated amounts MUST be drawn differently (hatched) and labelled.
- **FR-009**: Every chart's numbers MUST also be available as text, in Hebrew and English.

**More charts and comparisons**

- **FR-016**: The dashboard MUST compare the picked month's expenses and category totals with the previous month, and on request with the same month last year, in shekels and percent.
- **FR-017**: Each category MUST have a page with its 12 months ending at a picked month, its budget line, total and monthly average.
- **FR-018**: A tag's page MUST show its split by category, by month and by must or nice-to-have as charts, with the same amounts as its lists.
- **FR-019**: A year view MUST show a calendar year's income, expenses and what's left, its months side by side, must vs. nice-to-have, and each category's year total and monthly average; every figure the exact sum of its months'.

**Today**

- **FR-010**: Today MUST show this month's spending against budget, and the categories at 80% or more, while the month has budgets.

**Shared rules**

- **FR-011**: Budgets and alerts sent MUST be house tables with `house_id`, row level security, audit columns and the audit log, and soft delete; only the house's adults may read or change them, enforced by the app and by the database, with isolation tests.
- **FR-012**: All new screens and texts MUST be in Hebrew and English, mobile-first, built from the shared components (`@/ui`), inside the app frame of spec 006, with logical start/end layout so charts read right-to-left in Hebrew.
- **FR-013**: The feature MUST sit behind its own release switch (`dashboard`): off in production until the product owner approves it, on locally and on previews.
- **FR-014**: Free tiers only: charts MUST NOT need a paid service; a new dependency for charts needs a decision-log entry.
- **FR-015**: An alert MUST never be sent for a change that didn't save, and never twice for the same budget, month and threshold.

### Key Entities

- **Budget**: one category's monthly amount in agorot, from a month on (a later change starts a new amount from its month). Soft-deleted when removed.
- **Budget alert sent**: that a budget's 80% or 100% alert went out for a month, so it isn't sent again.
- **Dashboard month, category page, year view**: not stored; worked out from spec 003's month rows, income, recurring bills, stores, trips and tags.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An adult answers "are we on budget this month, and where is the money going?" from one screen, without adding anything up themselves.
- **SC-002**: The dashboard opens, and moves to another month, in under 1 second 9 times out of 10 (ui-ux.md speed targets), for a house with 3 years of data.
- **SC-003**: Over the automated tests, every number on the dashboard equals spec 003's totals for the same month, to the agora, including months with refunds, spread bills and estimates.
- **SC-004**: A budget alert reaches every adult within 1 minute of the change that crossed the threshold, outside their quiet hours (spec 008 SC-001), and never twice for the same threshold in a month.
- **SC-005**: Setting a budget for a category takes under 15 seconds.
- **SC-006**: The isolation tests prove zero cross-house or kid access to budgets, alerts and dashboard data.
- **SC-007**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.
- **SC-008**: The household stops keeping a budget column, and the yearly tab, in the Google Sheet.
- **SC-009**: Every figure in the comparison, the category page and the year view equals the matching months' dashboard figures, to the agora, over the automated tests.

## Out of Scope

- **Weekly digest** (with its "month's spending against budget"): a later milestone 3 spec ([notifications.md](../../docs/product/notifications.md#weekly-digest)).
- **Documents and renewals**, and upcoming renewals on Today: the documents spec.
- **House themes, celebrations, dark mode**: a later milestone 3 spec.
- **Budgets per tag, per member, or yearly budgets**: not in the product docs.
- **Rolling unspent budget into the next month**: not in the product docs.
- **A "what actually left the account" view**, remaining balance on loans, "for whom" on expenses, sub-categories, item price comparison: phase 2.
- **Exporting the dashboard** (Google Sheets export): phase 2.

## Assumptions

- **Who sets budgets**: admins and adults, as with every house setting ([houses-and-members.md](../../docs/product/houses-and-members.md#house-settings-admins-and-adults)); budgets live in money settings next to categories, stores and tags.
- **"Get budget alerts"** in the roles table means admins and adults; kids have no login.
- **The data model** already lists `budgets` (category, monthly amount, effective from) and `budget_alerts_sent` (budget, month, threshold); the plan confirms or adjusts them.
- **Spec 003's month totals are the one source of truth**: the dashboard and budgets read the same month rows, so they can't disagree with the expense list; the dashboard takes over the month summary's place, so spec 003's month-summary tests move to the dashboard.
- **The month picker** goes back to the house's first month with data and forward to months that already have expected bills or future-dated expenses.
- **Charts** need a way to draw a pie, bars and a trend line in Hebrew (right to left) and English; ui-components.md says charts come in milestone 3 with the same tokens. Whether that's our own drawing or a free library is a plan decision, with a decision-log entry if it adds a dependency.
- **Alert texts** name the category in the recipient's language (default categories are translated; the house's own names are as typed).
- **Every "default assumed" point** in this spec (budget changes from the current month, removal with undo, hidden categories' budgets, no setup step, one alert per threshold per month, only 100% when jumping past both, the person who caused it also alerted, no alerts for past months, alerting at once when a budget is lowered under spending, the 12 months ending at the picked month, budget order and totals, stores' averages from trips only, all-time tag totals, upcoming list only for the current month, Today's budget section and place, future-dated expenses; and for the added charts: the comparison's order and default, full totals in comparisons, where the category page opens from, averages over months with data, the calendar year and its link) is proposed here; the product docs don't say. Confirm or change.
- **Release switches**: `dashboard` is new; the dashboard also needs `finance`, alerts also need `notifications`, and Stores' trips need `shopping` (without it, Stores shows spending only).
- **Product documents** updated with this spec: finance.md (budgets' rules, alerts on real spending only, the dashboard replacing the month summary, upcoming large expenses), notifications.md (budget alert details), ui-ux.md (Today's budget section, the dashboard's place in navigation), each with a change-log line.
- **Seeded test data** gains, for House A, budgets on several categories (one past 80%, one over 100%, one with an estimate in it, one changed mid-year), yearly and every-2-months bills for upcoming expenses, and 12+ months of expenses and income for the trend; House B stays empty for isolation tests.
- **Workflow**: tasks for this spec follow the per-task routine, or `/batch-tasks` when the product owner calls it.
