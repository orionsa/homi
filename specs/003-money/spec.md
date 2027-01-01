# Feature Specification: Money

**Feature Branch**: `003-money/spec`

**Created**: 2026-12-07

**Status**: Draft, waiting for the product owner's approval

**Clarified**: 2026-12-07: the month summary's scope; which months a spread bill covers; finance.md's four assumed rules confirmed; what happens to a removed member's income and bills; fixed bills confirmed with "Paid" (product owner; see Clarifications).

**Input**: User description: "Money (finance), moved ahead to be the next feature after Houses and members. Behaviour comes from docs/product/finance.md: expenses with quick add, recurring expenses (fixed and variable with estimates, counted in the month paid or spread over the months covered), income (recurring and one-off), refunds linked to an expense, tags, categories (default list plus the house's own), stores. Links from shopping trips and finished tasks to expenses are out of scope (those features don't exist yet), but an expense's "came from" must be ready for them. Budgets, the full dashboard and the weekly digest stay in a later milestone. Notifications show in the app only (phone push comes later). Open question for the owner: a simple monthly totals screen, so the Google Sheet can be dropped before the dashboard arrives."

**Sources**: [finance.md](../../docs/product/finance.md), [houses-and-members.md](../../docs/product/houses-and-members.md) (roles, onboarding step "Money basics"), [00-overview.md](../../docs/product/00-overview.md), [notifications.md](../../docs/product/notifications.md), [ui-ux.md](../../docs/product/ui-ux.md), [data-model.md](../../docs/architecture/data-model.md) (finance), [spec 002](../002-houses-and-members/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Today the household's money lives in a Google Sheet, one tab per month, filled in by hand. This spec moves it into Homi, so a house can run a whole month in the app and stop updating the Sheet:

- any adult adds an **expense** in a few seconds, and sees, edits or deletes the month's expenses;
- **recurring bills** (mortgage, city tax, electricity) are set up once. fixed amounts count in their month as "expected" until an adult taps "Paid"; variable ones show an **estimate** until the real bill is entered;
- **income** (each adult's contribution to the household, child allowance, one-off bonuses) is recorded, the recurring kind every month by itself;
- a **refund** belongs to the expense it refunds and lowers that expense's month;
- **tags** show what a trip or project cost across categories and months;
- each house keeps its own **categories** (starting from a default list) and **stores**;
- a new house gets a **"Money basics"** setup step (contributions and common bills).

Money comes before tasks and shopping (product owner, 2026-12-07). Shopping trips and finished tasks will later create expenses; this spec prepares every expense to say where it came from.

**Actors**

- **Adult**: an admin or adult member. In phase 1 every member with a login is an adult or an admin, and every one of them sees and changes all of the house's money ([houses-and-members.md](../../docs/product/houses-and-members.md#roles)).
- **Kid**: a profile without a login. Can be "for whom" on an expense; never sees money.
- **Scheduled job**: adds recurring income at the start of each month. Bills are never paid by the job; an adult confirms each one.
- **Product owner**: reviews and tests every change on a preview link.

## Clarifications

### Session 2026-12-07

- Q: How much of a month summary should this spec include? → A: Income, expenses and what's left, each category's total, and must vs. nice-to-have; charts, budgets and trends stay in milestone 3.
- Q: When a bill is spread over the months it covers, which months should it count in by default? → A: Asked once per bill when setting it up: the months before the month it's paid in (default) or the payment month and the following ones.
- Q: Should the four rules finance.md marks as "default assumed" be confirmed as written? → A: Yes: payment methods are credit card, cash, bank transfer and other, optional with no default; an expense's refunds together can't be more than the expense; tag names are unique in the house ignoring upper and lower case; recurring bills don't pass their tags to later expenses.
- Q: When a member is removed from the house, what should happen to the recurring income and recurring bills that name them? → A: Their recurring income stops from the month after removal; their recurring bills keep running, marked "former member", and a card asks an adult to pick a new payer.
- Q: Before a fixed bill's payment day comes, should it already count in that month's totals? → A: Yes, from the 1st of the month, marked "expected"; it becomes a real expense only when an adult taps "Paid" (nothing is added by itself).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add an expense in seconds, and see the month's expenses (Priority: P1)

An adult pays for groceries, opens Homi, taps "+ Expense", types the amount, picks a category, leaves "must" as it is and saves. The expense appears in this month's list. Later they open it to add a description and tags, fix the amount, or delete it, and can undo the delete.

**Why this priority**: This is the core habit the Sheet is replaced by. Everything else in money builds on expenses.

**Independent Test**: On a preview link, as House A's adult, add an expense with quick add (amount, category, save), see it in this month's list, open it and change the amount and the payer, delete it, undo, then find it in "Deleted" and restore it again after a second delete.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult on the home screen or the money screen, **When** they tap "+ Expense", **Then** a quick-add form opens with the amount field focused (number keypad on a phone), a category picker, "must" already selected, and Save; date (today), payer (them) and the rest have defaults and are reachable under "More details" without leaving the form.
2. **AC-1.2** — **Given** the quick-add form, **When** they enter an amount and pick a category and save, **Then** the expense is saved with today's date in the house time zone, them as payer, "must", source "manual", and appears at once in this month's list and totals.
3. **AC-1.3** — **Given** an amount, **When** it is entered, **Then** it accepts shekels with up to two decimals (agorot), must be more than ₪0 and at most ₪9,999,999.99, and is always stored and added up exactly, to the agora.
4. **AC-1.4** — **Given** "More details", **When** it is opened, **Then** it offers: date (any date, past or future), paid by (any active adult or admin of the house), payment method (credit card, cash, bank transfer, other, or none), description (up to 200 characters), tags (User Story 6), store (User Story 7) and for whom (any active members, kids included).
5. **AC-1.5** — **Given** the money screen for a month, **When** it opens, **Then** it lists that month's expenses, newest date first, each with amount, category, description (or category name when there is none), payer's avatar, and a mark when it is nice-to-have, an estimate or expected, or refunded; the person can move to the previous or next month, and filter the list by category.
6. **AC-1.6** — **Given** an expense, **When** any adult opens it and changes any field and saves, **Then** the change shows at once for everyone, and its month changes if its date moved into another month.
7. **AC-1.7** — **Given** an expense, **When** an adult deletes it, **Then** it disappears from the list and totals, a message offers "Undo" for a few seconds, and the expense is kept and listed under "Deleted" in money settings, where any adult can restore it unchanged.
8. **AC-1.8** — **Given** an expense created by a recurring bill (User Story 3), **When** an adult edits its amount, category, must or payer, **Then** they are asked "just this one" or "from now on"; "from now on" also changes the bill from that period on (AC-3.8).
9. **AC-1.9** — **Given** any expense, **When** it is shown, **Then** it shows where it came from: added by hand, or from a recurring bill (with a link to the bill). Shopping trips and tasks will add their own sources later.

---

### User Story 2 - See the month's totals (Priority: P1)

At the top of the money screen, an adult sees the month at a glance: income, expenses and what's left, then each category's total and the must vs. nice-to-have split. Totals already include bills that haven't arrived yet, marked as estimates.

**Why this priority**: The Sheet's main job is totals. Without them the Sheet stays in use, whatever else is built.

**Independent Test**: On a preview link, in a test month with known expenses, income, a refund and an estimated bill, the month summary shows exactly the totals worked out by hand, with the estimated part marked.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a month, **When** the money screen opens on it, **Then** it shows the month's income, its expenses and what's left (income minus expenses), each to the agora.
2. **AC-2.2** — **Given** a month's expenses, **When** totals are worked out, **Then** each expense counts with what it finally cost (paid minus refunds) in the months it counts in (AC-3.4, AC-5.3), plus the expected amounts and estimates of recurring bills not yet paid in that month.
3. **AC-2.3** — **Given** a month with estimates or expected bills in it, **When** its totals are shown, **Then** the expense total says how much of it is estimated or expected, and the month is marked "includes estimates" until every bill in it has its real amount.
4. **AC-2.4** — **Given** the month summary, **When** the person opens "By category", **Then** they see every category with spending that month and its total, largest first, adding up exactly to the month's expenses; tapping a category filters the list to it.
5. **AC-2.5** — **Given** the month summary, **When** it is shown, **Then** it shows the month's must total and nice-to-have total, which together equal the month's expenses.

---

### User Story 3 - Recurring bills, with estimates for variable ones (Priority: P1)

An adult sets up the mortgage once: amount, category, monthly, fixed. From then on it counts in every month as "expected", and on payment day it shows on a "Bills waiting for you" card, where one tap on "Paid" turns it into a real expense. They set up electricity as every 2 months, variable, spread over the months it covers, with an estimate of ₪420 a month. January and February show ₪420 each, marked as estimates. When the ₪900 bill is paid in March, the adult enters it, and January and February become ₪450 each.

**Why this priority**: Recurring bills are most of a household's spending. Without them, every month's picture is incomplete until each bill arrives, and the "Nothing silently wrong" principle requires estimates to be marked.

**Independent Test**: On a preview link, set up a fixed monthly bill and a variable every-2-months spread bill, see the fixed bill counted as "expected" in this month and the variable bill's estimates in their months; tap "Paid" on the fixed bill and see it become a real expense; enter the real bill and see the estimates replaced by the split real amount.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an adult, **When** they set up a recurring bill, **Then** they give a name, amount, category, must (default yes), payer, payment method (optional), how often (monthly, every 2 months, yearly), first payment date, end date (optional, for loans), fixed or variable amount, and how it's counted (in the month paid, or spread over the months it covers; default: in the month paid for monthly and yearly bills, spread for every-2-months bills). A spread bill also asks which months it covers: the months before the month it's paid in (default, for bills charged after use, like electricity) or the payment month and the following ones (for bills paid in advance).
2. **AC-3.2** — **Given** a fixed bill, **When** a month it counts in begins, **Then** it counts in that month's totals at its current amount, marked "expected", until an adult confirms it. Its payment date is the same day of the month as the first payment date (or the month's last day when that day doesn't exist).
3. **AC-3.3** — **Given** a fixed bill that is expected, **When** an adult taps "Paid" (on the bill, or on the "Bills waiting for you" card from its payment date on), **Then** a real expense is created once, dated its payment date (changeable), with the bill's current amount (changeable for "just this one"), category, must, payer and payment method, source "recurring bill", and the "expected" amount disappears. Confirming the same period twice, from two phones, creates one expense. Homi never creates it without an adult's tap.
4. **AC-3.4** — **Given** a bill counted "spread", **When** it is paid, **Then** it counts in the months it covers, split evenly, with any agora that doesn't split evenly in the first month, so the months always add up to the bill. It covers as many months as its frequency (2 for every-2-months, 12 for yearly), either the months before the month it's paid in or the payment month and the following ones, as chosen for that bill (AC-3.1). Example: an every-2-months bill paid in March covers January and February ("before") or March and April ("from the payment month").
5. **AC-3.5** — **Given** a variable bill, **When** its months come, **Then** each month it covers shows an estimate: the per-month amount of its last real bill, or the amount entered when it was set up if no real bill exists yet. Estimates are always marked as estimates, in lists and totals.
6. **AC-3.6** — **Given** bills whose payment date has come without being confirmed, **When** an adult opens the money screen or the home screen, **Then** a "Bills waiting for you" card lists them: fixed bills with "Paid" (AC-3.3), variable bills with "Enter amount" (AC-3.7). A bill stays on the card, and keeps counting as expected or estimated, until it is confirmed, however many months pass.
7. **AC-3.7** — **Given** a waiting bill, **When** an adult enters the real amount, the date paid (default today) and the months it covers (prefilled, changeable), **Then** a real expense is created for it, split over those months as in AC-3.4, the estimates for those months disappear, and the bill's next estimates use the new per-month amount. Example: estimates of ₪420 for January and February, a ₪900 bill paid in March: January and February become ₪450 each.
8. **AC-3.8** — **Given** a recurring bill, **When** an adult changes its amount, category, must, payer or payment method, **Then** they are asked "just this one" (only the selected period) or "from now on" (this period and every later one). Periods before it are never changed, but each can be edited on its own.
9. **AC-3.9** — **Given** a recurring bill, **When** an adult stops it (sets or changes its end date), **Then** no period after the end date is added or estimated; expenses already added stay.
10. **AC-3.10** — **Given** a recurring bill, **When** an adult deletes it, **Then** it and its future and unpaid periods disappear, the expenses it already added stay, and it can be restored from "Deleted"; a restored bill continues from the current period, without adding the periods missed while it was deleted.
11. **AC-3.11** — **Given** the money screen, **When** an adult opens "Recurring bills", **Then** they see every active bill with its amount (or latest estimate), how often, next payment date and whether it is fixed or variable.

---

### User Story 4 - Income (Priority: P2)

Each adult's monthly contribution to the household and the child allowance are set up once and added every month by themselves. A bonus is added once. Income is the top line of the month.

**Why this priority**: "What's left" needs income, but expenses alone already replace most of the Sheet's daily use.

**Independent Test**: On a preview link, set up a recurring contribution for each adult and a household child allowance, add a one-off bonus, see all of them in the month's income; change one contribution "from now on" in a later month and see earlier months unchanged.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an adult, **When** they set up recurring income, **Then** they give a name, monthly amount, who it belongs to (one adult or admin of the house, or "household" for income like child allowance), start month and optional end month.
2. **AC-4.2** — **Given** recurring income, **When** a month it covers begins, **Then** that month's income entry is there with the current amount, exactly once: the hourly job adds it, and so does opening a screen that shows income or the balance, if it's missing (changed 2027-01-01, product owner).
3. **AC-4.3** — **Given** an adult, **When** they add one-off income, **Then** they give an amount, date (default today), who it belongs to (an adult or "household") and an optional description, and it counts in the month of its date.
4. **AC-4.4** — **Given** a month's income entry from recurring income, **When** an adult changes its amount, **Then** they are asked "just this month" or "from now on"; earlier months never change.
5. **AC-4.5** — **Given** the money screen, **When** an adult opens a month's income, **Then** they see each entry with its amount, who it belongs to and whether it is recurring or one-off, and can edit or delete it (with restore from "Deleted", as in AC-1.7).
6. **AC-4.6** — **Given** recurring income, **When** an adult stops or deletes it, **Then** it behaves like a recurring bill (AC-3.9, AC-3.10).
7. **AC-4.7** — **Given** a member with recurring income who is removed from the house or leaves it (spec 002, AC-3.7, AC-3.9), **When** the removal happens, **Then** their recurring income ends with the month of removal (no entry is added for later months, entries already added stay), and this is in the audit log as part of the removal.
8. **AC-4.8** — **Given** recurring bills whose payer is removed from the house or leaves it, **When** an adult opens the money screen or the home screen, **Then** the bills keep counting and can still be confirmed, with the payer shown as "former member", and a "Choose a new payer" card lists them until each has a new payer ("from now on", AC-3.8).

---

### User Story 5 - Refunds (Priority: P2)

A flight paid in February for ₪3,000 is cancelled and refunded in April. The adult opens the February expense and adds the refund. February's spending drops by ₪3,000; April is unchanged.

**Why this priority**: Refunds are infrequent but large; without them, a month's spending is wrong by the refunded amount.

**Independent Test**: On a preview link, add an expense in a past month, add a partial refund dated today, and see the past month's totals drop by the refund while this month's stay the same; try to refund more than what's left and be refused.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** an expense, **When** an adult chooses "Refund", **Then** they give an amount, the date received (default today) and an optional description.
2. **AC-5.2** — **Given** an expense with refunds, **When** a new refund (or an edit) would make its refunds add up to more than the expense, **Then** it is refused with a message saying how much can still be refunded.
3. **AC-5.3** — **Given** a refund, **When** totals are worked out, **Then** it lowers its expense's months, not the month it arrived: all of it in the one month for an expense counted when paid, and in proportion across the months for a spread expense, so each month's share of the expense minus its share of the refunds never goes below zero.
4. **AC-5.4** — **Given** a refund, **When** it is shown or counted, **Then** it has its expense's category, must or nice-to-have and tags; if those change on the expense, the refund follows.
5. **AC-5.5** — **Given** an expense with refunds, **When** it is shown, **Then** it shows the amount paid, the amount refunded and what it finally cost; lists and totals use what it finally cost.
6. **AC-5.6** — **Given** an expense with refunds, **When** an adult tries to lower its amount below its refunds, **Then** it is refused with a message.
7. **AC-5.7** — **Given** a refund, **When** an adult edits or deletes it, **Then** the expense's months are worked out again; a deleted refund can be restored from "Deleted".

---

### User Story 6 - Tags: what a trip or project cost (Priority: P2)

While adding expenses for a trip, an adult types "Greece 2026" in tags and creates the tag. Flights in February, the hotel in May and meals in June all carry it. The tag's page shows what the trip finally cost, split by category, month and must or nice-to-have. After the trip, the tag is archived.

**Why this priority**: Decided for phase 1 by the product owner (2026-12-04), and the Sheet can't answer "what did Greece cost" across months.

**Independent Test**: On a preview link, tag expenses in three different months and categories, add a refund to one, and see the tag's page total equal the sum of what they finally cost; archive the tag and see it gone from the picker but still on its expenses.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** the tags field on an expense, **When** an adult types a few letters, **Then** matching unarchived tags of the house are suggested; typing a new name and confirming creates the tag. Names are 1–40 characters and unique in the house, ignoring upper and lower case: typing an existing name in another case picks the existing tag.
2. **AC-6.2** — **Given** an expense, **When** an adult adds or removes tags, **Then** it can have any number of tags, including expenses created by a recurring bill; a recurring bill doesn't pass tags to its later expenses.
3. **AC-6.3** — **Given** a tag, **When** its page is opened, **Then** it shows what its expenses finally cost in total (refunds included), split by category, by month and by must or nice-to-have, and the list of its expenses with their refunds.
4. **AC-6.4** — **Given** an expense with two tags, **When** each tag's total is shown, **Then** the expense counts fully in both, and no screen adds tag totals together.
5. **AC-6.5** — **Given** a tag, **When** an adult renames it, **Then** the new name shows everywhere, still unique ignoring case.
6. **AC-6.6** — **Given** a tag, **When** an adult archives it, **Then** it is no longer suggested, but stays on its expenses and its page stays reachable from the tags list; it can be unarchived.
7. **AC-6.7** — **Given** a tag on at least one expense, **When** an adult tries to delete it, **Then** they are offered to archive it instead; a tag on no expense can be deleted (and restored from "Deleted").

---

### User Story 7 - The house's categories and stores (Priority: P2)

Every house starts with the default category list. An adult adds "Pets", renames "Food out", hides "Loans" (not relevant to them) and moves "Supermarket" to the top. Stores (Shufersal, Rami Levy) are added while entering an expense.

**Why this priority**: The default list works from day one; changing it is needed soon but nothing is blocked without it.

**Independent Test**: On a preview link, add a category, rename and reorder one, hide one and see it gone from the picker but still on old expenses; try to delete a category in use, move its expenses to another one, then delete it.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** a house, **When** it is created (or, for houses that already exist, when this feature is installed), **Then** it has the default category list from [finance.md](../../docs/product/finance.md#categories) in that order, each with an icon and colour, shown in each member's language.
2. **AC-7.2** — **Given** an adult in money settings, **When** they add a category (name 1–30 characters, an emoji and a colour) or rename one, **Then** it shows with that name in both languages, everywhere.
3. **AC-7.3** — **Given** the categories list, **When** an adult reorders categories, **Then** pickers and the category totals' ties follow the new order for everyone.
4. **AC-7.4** — **Given** a category, **When** an adult hides it, **Then** it is no longer offered when picking a category, but stays on its expenses and bills and in totals; it can be shown again.
5. **AC-7.5** — **Given** a category with expenses or recurring bills, **When** an adult tries to delete it, **Then** they are asked to pick another category to move them to; confirming moves every one of them (each move in the audit log) and then deletes the category. A category with nothing in it is deleted at once, and can be restored from "Deleted".
6. **AC-7.6** — **Given** the store field on an expense, **When** an adult types, **Then** matching stores of the house are suggested and a new name creates a store (1–40 characters, unique ignoring case). In money settings stores can be renamed and hidden like categories.

---

### User Story 8 - Money basics during setup (Priority: P3)

When a house is created, after the members step, the admin is offered "Money basics": each adult's monthly contribution, and a checklist of common bills (mortgage or rent, city tax, electricity, water, internet, home insurance) to fill in amounts. Each filled-in line becomes recurring income or a recurring bill. Skipped, it waits in the setup checklist.

**Why this priority**: Saves setting up the usual bills one by one, but everything it does can also be done from the money screens.

**Independent Test**: On a preview link, create a house, fill in a contribution and two bills in "Money basics" and skip the rest, and see one recurring income and two recurring bills with the suggested settings; in an existing house, see "Money basics" in the setup checklist.

**Acceptance Scenarios**:

1. **AC-8.1** — **Given** an admin finishing the members step of creating a house, **When** they continue, **Then** the "Money basics" step is shown, and it can be skipped like the other steps (spec 002, AC-1.6).
2. **AC-8.2** — **Given** the step, **When** it is shown, **Then** it has a monthly contribution field for each active adult and admin of the house, and the common bills, each with an amount field and its suggested settings (Assumptions), which can be changed before saving.
3. **AC-8.3** — **Given** the step, **When** the admin saves, **Then** each filled-in contribution becomes recurring income starting this month, each filled-in bill becomes a recurring bill (User Story 3), empty lines are ignored, and the step is finished.
4. **AC-8.4** — **Given** a house whose "Money basics" step isn't finished (including every house that existed before this feature), **When** an admin opens the home screen, **Then** the setup checklist shows it, as in spec 002, AC-1.7.

---

### User Story 9 - Only the house's adults see its money (Priority: P1)

Whatever path someone uses (the app's screens or a direct request), only the house's adults and admins can read or change its money, and every change is recorded.

**Why this priority**: Money is the most private data in the app; a gap here is a security bug, not a missing feature.

**Independent Test**: Automated tests try every action in this spec as admin, adult, a member of another house and a newcomer, and only the allowed ones succeed.

**Acceptance Scenarios**:

1. **AC-9.1** — **Given** a member of House A, **When** they try to read or change any money record of House B (expenses, bills, income, refunds, tags, categories, stores), **Then** it is refused and nothing about House B is revealed.
2. **AC-9.2** — **Given** a newcomer (no house) or a removed member, **When** they try to read or change any money record, **Then** it is refused.
3. **AC-9.3** — **Given** an admin or adult of a house, **When** they do any action in this spec, **Then** it succeeds; there is no difference between admins and adults in money.
4. **AC-9.4** — **Given** any change in this spec (created, changed, deleted, restored, including changes made by the daily job), **When** it happens, **Then** it is in the house's audit log with who did it (or "Homi" for the job), when, and what changed.
5. **AC-9.5** — **Given** the release switch `finance` is off in production, **When** anyone opens a money screen or the "+ Expense" button would appear, **Then** money is not offered and its addresses answer "page not found"; the daily job adds no income for houses in production.

---

### Edge Cases

- **A payment date on the 29th–31st**: in shorter months the payment date is the month's last day (AC-3.2).
- **A fixed bill paid early**: "Paid" is available before its payment date too; the date can be changed when confirming.
- **A fixed bill not paid this month** (skipped or cancelled): an adult deletes that one period ("just this one"); it stops counting in the month.
- **The daily job misses a day** (the service was down): its next run adds every income entry that fell due since, each exactly once.
- **A bill set up with a first payment date in the past**: its periods from that date up to today count as expected (fixed) or estimated (variable) as if the bill had existed, and wait on the "Bills waiting for you" card; before saving, the person is told how many past periods there are and can mark them all as paid at once.
- **A month with no income**: what's left is negative and shown as such, with a minus sign; never hidden.
- **A real bill much larger or smaller than its estimate**: accepted as entered; the next estimates follow it.
- **The real bill covers different months than expected** (a late or combined bill): the months are changeable when entering it (AC-3.7); estimates for every covered month are replaced.
- **A spread expense refunded in part**: the refund is split across its months in the same proportion, rounded down, and the agorot left over go one each to the months that were rounded down, earliest first, so no month goes below zero (AC-5.3; research R3).
- **An expense dated in the future**: counts in its future month; the month list and totals show it there.
- **A payer is removed from the house**: their expenses keep them as payer, shown as "former member"; their recurring income ends with the month of removal (AC-4.7); their recurring bills keep running and wait on a "Choose a new payer" card (AC-4.8). Household income (no member) is unaffected.
- **A removed member is restored with their house** (spec 002, AC-5.4): their recurring income isn't restarted by itself; an adult starts it again if needed.
- **A payer erases their account**: shown as "deleted member" (spec 001, [privacy.md](../../docs/product/privacy.md#erasing-your-account)); amounts stay.
- **Hidden category or archived tag on a recurring bill**: the bill keeps using it; it just isn't offered for new choices.
- **Two adults edit the same expense at the same moment**: the later save wins, both changes are in the audit log, and nobody sees an error.
- **Deleting an expense that has refunds**: its refunds are hidden with it and come back with it.
- **Deleting a house** (spec 002): all its money is hidden with it and restored with it; the daily job adds no income for a deleted house.
- **Times near midnight**: "today" and every month boundary follow the house time zone (Asia/Jerusalem), not the server's.
- **Very long descriptions or names**: limited as in the scenarios; shown truncated with an ellipsis (spec 001 rule).
- **A category, store or tag name that differs only by upper or lower case or spaces**: treated as the same name (trimmed, case ignored).

## Requirements *(mandatory)*

### Functional Requirements

**Expenses**

- **FR-001**: Adults MUST be able to add an expense with only amount and category, with defaults for everything else: must, today (house time zone), paid by me, no payment method.
- **FR-002**: Amounts MUST be shekels with agorot, greater than zero and at most ₪9,999,999.99, stored and added up exactly, and shown as in [ui-ux.md](../../docs/product/ui-ux.md#language-and-layout) (₪1,250.00).
- **FR-003**: An expense MUST have: amount, category, must or nice-to-have, date, payer (an active adult or admin when chosen), and optionally payment method (credit card, cash, bank transfer, other), description (up to 200 characters), tags, store, and for whom (any members).
- **FR-004**: Every expense MUST record where it came from: manual or recurring bill in this spec, with room for shopping trip and task later, each with a link back to its source.
- **FR-005**: "For whom" MUST be saved and editable on the expense but MUST NOT be used in any total in phase 1.
- **FR-006**: Any adult MUST be able to edit or delete any expense in the house; deleting MUST be a soft delete with "Undo" and a "Deleted" list from which any adult restores it unchanged.

**Months and totals**

- **FR-007**: Every expense MUST count in one or more calendar months: one month for an expense counted when paid, several for a spread recurring bill. A month's amounts MUST always add up exactly to the expense, the leftover agora in the first month.
- **FR-008**: A month's expenses MUST be what each of its expenses finally cost in that month (minus refunds), plus the expected amounts of fixed bills and the estimates of variable bills that count in it and are not yet confirmed.
- **FR-009**: Estimated and expected amounts MUST always be marked as such wherever they appear.
- **FR-010**: The money screen MUST show the month's income, expenses and what's left, totals by category, and must vs. nice-to-have.

**Recurring bills**

- **FR-011**: Adults MUST be able to set up, change, stop, delete and restore recurring bills: monthly, every 2 months or yearly; fixed or variable; counted in the month paid or spread over the months covered.
- **FR-012**: A scheduled job MUST run at least once a day and add recurring income at the start of each month. It MUST add each entry exactly once, catch up after missed runs, and skip deleted houses and houses where the feature is off.
- **FR-012a**: Bills MUST become real expenses only when an adult confirms them: "Paid" for a fixed bill (with the expected amount and date, changeable), or entering the real amount for a variable bill. Until then they count as "expected" (fixed) or as estimates (variable) in every month they count in.
- **FR-013**: Variable bills MUST show an estimate for each month they cover until the real amount is entered; the estimate MUST be the per-month amount of the last real bill, or the amount set up if none.
- **FR-014**: Bills past their payment date and not yet confirmed MUST appear on a "Bills waiting for you" card on the money screen and the home screen, with "Paid" for fixed bills and "Enter amount" for variable ones. (The notification for it is delivered by the notifications spec; see Out of Scope.)
- **FR-015**: Entering a real bill MUST create its expense over the months it covers, replace those months' estimates, and update later estimates.
- **FR-016**: Changing a recurring bill or recurring income MUST ask "just this one" or "from now on"; past periods MUST never change automatically.

**Income**

- **FR-017**: Adults MUST be able to record recurring income (per adult or for the household; monthly; start and optional end month) and one-off income (amount, date, adult or household, description), and edit, delete and restore income.
- **FR-017a**: Removing a member from the house (or their leaving) MUST end their recurring income with the month of removal, in the same change as the removal; their recurring bills MUST keep running and be listed on a "Choose a new payer" card until an adult picks a new payer.

**Refunds**

- **FR-018**: A refund MUST belong to exactly one expense, have an amount, date received and optional description, and use its expense's category, must or nice-to-have and tags.
- **FR-019**: A refund MUST lower its expense's months, never the month it arrives; an expense's refunds MUST never add up to more than the expense, and an expense's amount MUST never be lowered below its refunds.

**Tags, categories and stores**

- **FR-020**: Each house MUST have its own tag list: names unique ignoring case, created while tagging, any number per expense, renamable, archivable; a tag in use MUST NOT be deleted.
- **FR-021**: A tag's page MUST show what its expenses finally cost in total and by category, month and must or nice-to-have, and list its expenses with their refunds.
- **FR-022**: Each house MUST start with the default category list and be able to add, rename, hide, reorder and delete categories; a category with expenses or bills MUST only be deleted after they are moved to another category.
- **FR-023**: Each house MUST have its own store list, added while entering an expense, renamable and hidable.

**Setup**

- **FR-024**: House creation MUST offer a "Money basics" step after the members step (contributions and common bills), skippable and shown in the setup checklist for admins until finished, including for houses created before this feature.

**Shared rules**

- **FR-025**: Only active adults and admins of a house MUST be able to read or change its money, enforced by the app and by the database; kids and people outside the house never can.
- **FR-026**: Every change in this spec, including the scheduled job's, MUST be in the house's audit log (who, when, before and after).
- **FR-027**: Every new table MUST follow spec 001's household-table rules, and isolation tests MUST prove that no member can read or change another house's money.
- **FR-028**: All new screens MUST be in Hebrew and English, mobile-first, built from the shared components; amounts and dates follow the app's formats.
- **FR-029**: The feature MUST sit behind its own release switch (`finance`): off in production until the product owner approves it, on locally and on previews.

### Key Entities

- **Category**: a kind of spending in one house. Name (default names in Hebrew and English; the house's own names as typed), icon, colour, order, hidden, deleted.
- **Store**: a place the house buys from. Name, hidden.
- **Expense**: money spent. Amount, category, must or nice-to-have, date, payer, payment method, description, store, source (manual, recurring bill; later shopping trip, task) and link to it, for whom, tags, deleted.
- **Expense month**: the part of an expense that counts in one calendar month. Month, amount; together they add up to the expense.
- **Recurring bill**: a bill set up once. Name, how often, counting mode, which months a spread bill covers (before the payment month, or from it), fixed or variable, first payment date, end date; its amount, category, must, payer and payment method have versions with a "from" period, so changes apply "from now on" without touching the past.
- **Bill period**: one occurrence of a recurring bill. The months it covers, expected amount, whether it is an estimate, status (expected, waiting, paid) and the expense it became.
- **Income**: recurring (name, member or household, start and end month, monthly amount with versions) or a one-off entry; each month's entry counts in that month.
- **Refund**: money back for one expense. Amount, date received, description.
- **Tag**: a name in the house's tag list, archived or not, on any number of expenses.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An adult adds an expense with quick add (amount, category, save) in under 5 seconds from tapping "+ Expense", on a phone.
- **SC-002**: For every month in the test data, the money screen's totals equal the totals worked out by hand from the same records, to the agora, including spread bills, estimates and refunds.
- **SC-003**: For every expense, its month amounts add up exactly to the expense; for every expense with refunds, no month's final amount is below zero and the refunds never exceed the expense.
- **SC-004**: Running the daily job twice for the same day, or after missing days, produces exactly the same income as running it once a day; confirming a bill twice produces one expense.
- **SC-005**: The isolation tests prove zero cross-house reads or changes for every action and every new table in this spec.
- **SC-006**: The role tests prove that 100% of the actions in this spec succeed for admins and adults of the house and are refused for everyone else.
- **SC-007**: After deleting and restoring any money record (expense, refund, bill, income, tag, category), 100% of its data and its effect on totals are back as before.
- **SC-008**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.
- **SC-009**: A household can enter a full month (its bills, income and day-to-day spending) in Homi and read the same month totals they would have had in the Sheet.

## Out of Scope

- **Budgets and budget alerts**, the **full dashboard** (pie chart, 12-month trend, spending per store, tag tiles, upcoming large expenses) and the **weekly digest**: milestone 3.
- **Shopping trips creating expenses** and **"Did this cost anything?"** when a task is done: the shopping and tasks specs add them, using the expense source prepared here (FR-004).
- **Phone notifications and the in-app notification list**: the notifications spec, which also delivers the reminder for bills waiting to be confirmed ([notifications.md](../../docs/product/notifications.md#catalog)). This spec shows waiting bills as a card instead (FR-014).
- **The bottom bar and the Today screen**: money is reached from the home screen in this spec; the bottom bar and Today come with their own spec.
- **Phase 2**: export to and import from Google Sheets, "what actually left the account", remaining loan balance, "for whom" in totals, receipt photos, sub-categories, item prices.
- **Other currencies**: amounts are always in shekels; the original amount can go in the description.

## Assumptions

- **Every member with a login is an adult or admin**, so "adults" in this spec means every signed-in member; admins and adults have the same money rights ([houses-and-members.md](../../docs/product/houses-and-members.md#roles)).
- **Payment methods** (credit card, cash, bank transfer, other; optional, no default), **refunds never adding up to more than the expense**, **tag names unique ignoring case** and **recurring bills not passing tags on** were assumed in finance.md and confirmed by the product owner on 2026-12-07.
- **Which months a spread bill covers** is chosen per bill (clarified 2026-12-07): the months before the payment month by default, or the payment month and the following ones; changeable for a single bill when entering its real amount. Every-2-months bills default to spread; monthly and yearly bills default to counted in the month paid.
- **When a bill starts waiting**: from its payment date. Its payment date is the day of the month of its first payment date, every 1, 2 or 12 months.
- **Fixed bills count as "expected"** from the first day of each month they count in, so the month's total is complete from its first day, and become real expenses only when an adult taps "Paid" (clarified 2026-12-07).
- **Recurring income is added on the 1st of each month** and counts in that month.
- **"Undo" plus a "Deleted" list** is how soft-deleted money records are restored. The list is in money settings, shows deleted records of every kind with who deleted them and when, and keeps them indefinitely (overview: soft delete).
- **Restoring a recurring bill or income** doesn't add the periods missed while it was deleted; an adult adds those by hand if needed.
- **Removing a member** ends their recurring income and leaves their bills running with a "Choose a new payer" card (clarified 2026-12-07). Erasing an account (spec 001) counts as removal here.
- **New category names** are typed once and shown the same in both languages; the default list is translated.
- **Suggested settings for the common bills** in "Money basics": mortgage or rent: monthly, fixed, Housing; city tax: every 2 months, fixed, Housing, counted in the month paid; electricity and water: every 2 months, variable, Bills, spread; internet: monthly, fixed, Bills; home insurance: monthly, fixed, Housing. Their first payment date defaults to the 10th of this month, so they count from the month the house starts (product owner, 2026-12-12, after testing; it was the 10th of next month), and can be changed.
- **The home screen** (spec 002's placeholder) gets a "Money" entry, a "+ Expense" button and the "Bills waiting for you" card, until the Today screen spec places them.
- **Seeded test data** gains a month of example money for House A (expenses, a spread bill, income, a refund, a tag) so the preview can be tested without typing a month in; House B stays empty for isolation tests.
- **The speed target** of under 5 seconds for an expense is still marked "default assumed" in ui-ux.md; this spec uses it as SC-001.
