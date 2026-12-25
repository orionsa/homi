# Feature Specification: Export money to Google Sheets

**Feature Branch**: `011-sheets-export/spec`

**Created**: 2026-12-22

**Status**: Approved and merged 2026-12-22 (PR #153), every default accepted; planned in [plan.md](plan.md)

**Input**: User description: "011 Google Sheets export (phase 2, item 1). Product owner's decisions on 2026-12-22: export money only: one tab per month, laid out like the house's current monthly sheets (expenses by category, income and totals). Both a one-time "Export now" that creates a spreadsheet, and "Keep it up to date", which refreshes the same spreadsheet every night as a readable second backup. Any adult may export (the same people who see money), into their own Google Drive. Every month with data, from the house's first expense to the current month. The exact layout of the current sheets is still to confirm with the owner."

**Sources**: [00-overview.md](../../docs/product/00-overview.md#data-portability) (data portability, phases), [finance.md](../../docs/product/finance.md) (expenses, recurring bills, estimates, income, refunds, tags, categories, budgets), [houses-and-members.md](../../docs/product/houses-and-members.md#roles) (roles; "once export exists, the app offers an export first" when deleting a house), [privacy.md](../../docs/product/privacy.md) (what Google receives, erasure), [notifications.md](../../docs/product/notifications.md#catalog), [spec 003](../003-money/spec.md), [spec 009](../009-finance-dashboard/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Before Homi, the house kept its money in a Google Sheet per month. Homi replaced it, but the house still wants its money **readable outside Homi**: to look at in a familiar sheet, to share with an accountant, or to keep as a second copy if Homi ever went away ("your data is never trapped"). This spec adds:

- **Export now:** any adult connects their Google Drive once and gets a new spreadsheet with **one tab per month**, from the house's first month with money to the current month, each laid out like the house's old monthly sheets: the month's expenses by category, its income, and its totals.
- **Keep it up to date:** the same spreadsheet is **refreshed every night**, so it always matches Homi, including past months that changed (a refund, a corrected bill).
- **Offered before deleting a house**, as the product docs promise.

It exports money only. Tasks, events, shopping and documents are out of scope (owner, 2026-12-22). Importing old sheets into Homi is a later spec (phase 2, item 3).

**Actors**

- **Adult**: an admin or adult member. Any adult may export and keep a copy up to date in their own Google Drive (owner, 2026-12-22).
- **Kid**: no login; nothing here.
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link.

## Clarifications

### Session 2026-12-22

- Q: What does the export include? → A: Money only.
- Q: One-time, ongoing, or both? → A: Both: "Export now", and "Keep it up to date", refreshed every night.
- Q: Who may export? → A: Any adult, into their own Google Drive.
- Q: Which months? → A: Every month with data, from the house's first to the current month.
- Q: How is a month's tab laid out? → A: Each expense in a row grouped by category with all its details and a total per category, then the income rows, then the month's totals (AC-2.1).

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Export now (Priority: P1)

Dana, an adult, opens Money settings → "Export to Google Sheets". Homi explains in a sentence what will happen: a new spreadsheet in her own Google Drive with one tab per month, and that Homi can only see the files it creates there. She taps "Connect Google Drive", agrees on Google's screen, and comes back to Homi. She taps "Export now"; a moment later Homi says "Your spreadsheet is ready" with a link "Open in Google Sheets". It opens with a tab for every month from the house's first month in Homi to this month.

**Why this priority**: It is the smallest piece that keeps the promise "your data is never trapped": the money leaves Homi in a form anyone can read.

**Independent Test**: On a preview link, as an adult of a house with several months of money, connect a Google account, export, and open the spreadsheet: one tab per month, in order, with this month last.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult in Money settings, **When** they open "Export to Google Sheets", **Then** they see what will be exported (the house's money, one tab per month), where (a new spreadsheet in their own Google Drive), and that Homi can see only the files it creates there, with "Connect Google Drive".
2. **AC-1.2** — **Given** an adult who hasn't connected Google Drive, **When** they tap "Connect Google Drive" and agree on Google's screen, **Then** they're back on the export screen, it says which Google account is connected, and "Export now" is offered.
3. **AC-1.3** — **Given** an adult on Google's screen, **When** they cancel or refuse, **Then** they're back on the export screen with "Not connected", nothing is saved, and they can try again.
4. **AC-1.4** — **Given** a connected adult, **When** they tap "Export now", **Then** a new spreadsheet named "Homi – <house name> – money" is created in their Drive, with one tab per month from the house's first month with money to the current month in order, and Homi shows "Your spreadsheet is ready" with "Open in Google Sheets".
5. **AC-1.5** — **Given** a house with no expenses or income yet, **When** an adult opens the export screen, **Then** "Export now" isn't offered and Homi says there's nothing to export yet.
6. **AC-1.6** — **Given** an adult who exported before, **When** they tap "Export now" again, **Then** a new spreadsheet is made (the earlier one stays in their Drive, untouched), and the export screen links to the latest one. *(each "Export now" makes a new spreadsheet: default assumed; confirm or change)*
7. **AC-1.7** — **Given** an export in progress, **When** it takes more than a moment, **Then** the screen says it's working and the adult can leave; Homi still finishes it, and the export screen shows the result when they come back.
8. **AC-1.8** — **Given** an export that fails (Google is unreachable or refuses), **When** it stops, **Then** Homi says so in plain words with "Try again", and no half-filled spreadsheet is left behind as if it were complete. *(a failed spreadsheet is moved to the Drive's trash: default assumed; confirm or change)*

---

### User Story 2 - What a month's tab holds (Priority: P1)

Dana opens the March tab. It reads like the old monthly sheet: each expense of March in a row, grouped under its category, with the category's total; then the month's income; then the totals: income, expenses and what's left, and must vs. nice-to-have. Amounts are real numbers in shekels, so her own formulas work on them. A bill that is still only expected or estimated says so.

**Why this priority**: The export is only useful if it reads like the house's own sheets and matches Homi's numbers to the agora.

**Independent Test**: Export the seeded house and compare one month's tab with that month in Homi: every expense and income, every category total and the month's totals are the same.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a month in Homi, **When** it is exported, **Then** its tab shows, from the top: each expense in a row, grouped by category in the house's category order, with date, description, must or nice-to-have, amount paid, refunded, final cost, paid by, payment method, store, tags and status (real, expected or estimate); each category's total under its rows; then the month's income, one row each, with date, description, member and amount; then the month's totals.
2. **AC-2.2** — **Given** an exported month, **When** its totals are compared with Homi's month (spec 003, and the dashboard of spec 009), **Then** income, expenses, what's left, each category's total and must vs. nice-to-have are equal to the agora.
3. **AC-2.3** — **Given** an expense with refunds, **When** its month is exported, **Then** its row shows the amount paid, the amount refunded and what it finally cost, the totals use what it finally cost, and the refunds are in the expense's month, not the month they arrived (finance.md, Refunds).
4. **AC-2.4** — **Given** a month with an expected fixed bill or an estimated variable bill, **When** it is exported, **Then** the row says "Expected" or "Estimate", it counts in the totals as Homi counts it, and the tab's totals say how much of the month is still expected or estimated.
5. **AC-2.5** — **Given** a spread bill (electricity over two months), **When** its months are exported, **Then** each month has its own share, as in Homi.
6. **AC-2.6** — **Given** a month with a budget on a category, **When** it is exported, **Then** the category's total shows next to its budget for that month. *(default assumed; confirm or change)*
7. **AC-2.7** — **Given** a month between the first and the current with no money at all, **When** it is exported, **Then** it still has a tab, with zero totals, so the months run without gaps.
8. **AC-2.8** — **Given** the adult's language, **When** the spreadsheet is made, **Then** tab names, headings and words like "Estimate" are in that language, and a Hebrew spreadsheet runs right to left; amounts are numbers formatted in shekels to the agora, and dates are dates.
9. **AC-2.9** — **Given** an exported spreadsheet, **When** it is opened, **Then** its first tab, "About", says it was made by Homi, for which house, by whom, when it was last updated, and that Homi's tabs are replaced on each update; then an "Overview" tab with one row per month: income, expenses, what's left. *(the About and Overview tabs: default assumed; confirm or change)*
10. **AC-2.10** — **Given** a deleted expense or income (soft-deleted in Homi), **When** its month is exported, **Then** it isn't in the tab, as it isn't in Homi's month.

---

### User Story 3 - Keep it up to date (Priority: P1)

After her first export Dana turns on "Keep it up to date". Every night Homi refreshes that spreadsheet: new expenses appear, a refund that arrived for February's flight lowers February, and a new month's tab appears on the 1st. The export screen says when it was last updated. When she turns it off, the spreadsheet stays in her Drive as it was.

**Why this priority**: The owner wants the export as a readable second backup; that only works if it keeps itself current without anyone remembering to export.

**Independent Test**: Turn on "Keep it up to date", change an expense in a past month and add a refund, run the nightly job by hand, and see both changes in the same spreadsheet.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an adult with an exported spreadsheet, **When** they turn on "Keep it up to date", **Then** that spreadsheet (the latest one) is the one kept up to date, and the screen says it's refreshed every night.
2. **AC-3.2** — **Given** "Keep it up to date" is on, **When** the nightly refresh runs, **Then** the same spreadsheet (same link) matches Homi as of that night: every month from the first to the current is rewritten, a new month gets its tab, and the About tab shows the time of the update.
3. **AC-3.3** — **Given** a past month that changed in Homi (a refund, a corrected or deleted expense, a real bill replacing an estimate), **When** the nightly refresh runs, **Then** that month's tab shows the change.
4. **AC-3.4** — **Given** the adult added their own tab to the spreadsheet, **When** the refresh runs, **Then** their tab is left as it is; only Homi's tabs are rewritten, and any edits inside Homi's tabs are replaced.
5. **AC-3.5** — **Given** "Keep it up to date" is on, **When** the adult turns it off, **Then** no more refreshes happen and the spreadsheet stays in their Drive as it last was.
6. **AC-3.6** — **Given** two adults in a house, **When** each turns on "Keep it up to date", **Then** each has their own spreadsheet in their own Drive, each refreshed every night. *(one kept copy per adult, not per house: default assumed; confirm or change)*
7. **AC-3.7** — **Given** "Keep it up to date" is on, **When** the adult opens the export screen, **Then** it shows the spreadsheet's link, when it was last updated, and whether the last update worked.
8. **AC-3.8** — **Given** the refresh time, **When** the nightly refresh runs, **Then** it runs once a night, after midnight on the house's clocks, so the day's changes are in it. *(around 03:00 house time: default assumed; confirm or change)*
9. **AC-3.9** — **Given** "Keep it up to date" is on, **When** the adult taps "Export now" again, **Then** the new spreadsheet is the one kept up to date from then on, the earlier one stays in their Drive as it last was, and the screen says so before they tap. *(product owner, 2026-12-25)*

---

### User Story 4 - When the copy can't be updated (Priority: P2)

Dana deletes the spreadsheet in Drive by mistake, or removes Homi's access in her Google account. The next night's refresh can't work. Homi doesn't keep failing quietly: it tells her, once, what happened and what to do, and the export screen says so too.

**Why this priority**: A backup that silently stopped is worse than none, because people rely on it.

**Independent Test**: With "Keep it up to date" on, trash the spreadsheet (or withdraw access), run the refresh by hand, and see the notification and the export screen's message.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** "Keep it up to date" is on, **When** the spreadsheet was deleted or moved to the trash, **Then** the refresh stops trying, "Keep it up to date" turns off, and the adult gets one notification "Your Homi spreadsheet couldn't be updated" that opens the export screen, which explains and offers "Export now" to start a new one. *(default assumed; confirm or change)*
2. **AC-4.2** — **Given** the adult withdrew Homi's access to their Drive, **When** the refresh runs, **Then** the same happens, and the export screen offers "Connect Google Drive" again.
3. **AC-4.3** — **Given** Google is unreachable or busy, **When** a nightly refresh fails, **Then** it's tried again the next night without telling anyone; only after 3 nights in a row without success does the adult get the notification, and "Keep it up to date" stays on. *(3 nights: default assumed; confirm or change)*
4. **AC-4.4** — **Given** the new notification type, **When** the adult opens Profile → Notifications, **Then** "Google Sheets export" can be turned off like the other types, and it is always kept in the notification list (spec 008).

---

### User Story 5 - Export before deleting the house (Priority: P3)

An admin goes to delete the house. Before the typed confirmation, Homi offers "Export the money to Google Sheets first", as the product docs promise.

**Why this priority**: It closes a promise in houses-and-members.md; deleting is rare.

**Independent Test**: As an admin, start deleting a house with money and see the offer; follow it to the export screen and come back.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** an admin starting to delete a house that has money, **When** the delete screen is shown, **Then** it offers "Export the money to Google Sheets first", opening the export screen; deleting itself isn't blocked by it.
2. **AC-5.2** — **Given** a deleted house, **When** the nightly refresh runs, **Then** no adult's spreadsheet of that house is refreshed, and the spreadsheets stay in their Drives as they last were. *(default assumed; confirm or change)*

---

### User Story 6 - Only the house's adults, and only their own Drive (Priority: P1)

Only adults can export, only their own house's money, and only into their own Google Drive. Homi can't read anything else in that Drive. When an adult leaves the house, is removed, or erases their account, Homi stops writing to their Drive and forgets its access.

**Why this priority**: Money is private to the house's adults, and access to someone's Google Drive is sensitive.

**Independent Test**: The isolation and role tests below, and a production check with the release switch off.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** a kid profile, an outsider or a member of another house, **When** they try to reach the export screen or start an export or refresh of this house, **Then** they get "not found" or are refused, and nothing is written anywhere.
2. **AC-6.2** — **Given** an adult connecting Google Drive, **When** Google asks for permission, **Then** Homi asks only to create files and use the files it created, never to see or change the adult's other files.
3. **AC-6.3** — **Given** an adult who leaves the house or is removed from it, **When** that happens, **Then** their "Keep it up to date" stops at once, Homi forgets their Drive access, and the spreadsheet stays in their Drive as it last was.
4. **AC-6.4** — **Given** an adult who erases their account (privacy.md), **When** erasure runs, **Then** Homi's stored access to their Drive is removed with the account; the spreadsheet in their own Drive is theirs and stays.
5. **AC-6.5** — **Given** an adult, **When** they tap "Disconnect Google Drive" on the export screen, **Then** "Keep it up to date" turns off, Homi forgets the access, and the spreadsheets stay in their Drive.
6. **AC-6.6** — **Given** Homi's stored access to an adult's Drive, **When** anything other than that adult's own export or refresh would use it, **Then** it can't: no other member, house or screen can read or use it, and it is never shown, logged or sent to the browser.
7. **AC-6.7** — **Given** production with the export's release switch off, **When** anyone uses Homi, **Then** there's no "Export to Google Sheets" in Money settings, no offer on the delete-house screen, no "Google Sheets export" notification setting, the export pages answer "page not found", and no refresh runs.
8. **AC-6.8** — **Given** the privacy page, **When** it is read, **Then** it says that an adult who exports gives Homi access only to the files Homi creates in their Drive, what goes into the spreadsheet (the house's money), and how to stop it.

### Edge Cases

- **Many months:** a house with several years of money gets one tab per month; the export still finishes (SC-002), and the Overview tab lists them all.
- **Categories renamed or hidden:** each month's tab uses today's category names; a hidden category with spending in a month still appears in that month.
- **A category with nothing in a month** isn't listed in that month's tab. *(default assumed; confirm or change)*
- **A removed member** who paid expenses shows as "former member", as in Homi.
- **Two exports at once** by the same adult (two taps, two devices): only one runs; the second is told one is already running.
- **The adult switched Google accounts:** the export goes to the account they connected on the export screen, which is shown by its address, not necessarily the one they sign in to Homi with.
- **Google's limits on how often a spreadsheet can be written:** a large refresh may take longer, but must finish within the night's run or be retried the next night (AC-4.3).
- **Time zone:** months are the house's months, as in Homi; an expense at 23:30 on 31 March is in March.
- **A spreadsheet the adult renamed or moved to another folder** is still the one refreshed.
- **The house's money starts more than 10 years ago** (over 120 months, usually a mistyped year): nothing is exported. The screen says which month it starts in and to check for a wrong date (product owner, 2026-12-25). A spreadsheet kept up to date stays as it was, and "Keep it up to date" stays on; the screen explains it straight away, and it counts as a failed night, so the adult is told after the third (AC-4.3). Once the date is corrected, the next night's refresh works by itself (product owner, 2026-12-25).
- **All the house's money was deleted:** a refresh leaves the About and Overview tabs, with no months.
- **The adult's Drive is full:** the export fails with a plain message (AC-1.8); a refresh counts it as a failed night (AC-4.3).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Homi MUST let any adult of a house connect their own Google Drive, asking Google only for access to files Homi creates (AC-1.2, AC-6.2).
- **FR-002**: Homi MUST let a connected adult create a new spreadsheet in their Drive holding the house's money, one tab per month from the house's first month with money to the current month, with no gaps (AC-1.4, AC-2.7).
- **FR-003**: Each month's tab MUST follow the house's current monthly sheet layout (AC-2.1) and MUST equal Homi's month to the agora: every expense and income, each category's total, income, expenses, what's left, and must vs. nice-to-have (AC-2.2).
- **FR-004**: The export MUST treat refunds, expected and estimated bills, spread bills, budgets and deleted entries exactly as Homi's month does, and say which amounts are expected or estimated (AC-2.3–2.6, AC-2.10).
- **FR-005**: The spreadsheet MUST be in the exporting adult's language, right to left in Hebrew, with amounts as numbers in shekels and dates as dates (AC-2.8), and MUST start with an About tab and an Overview tab (AC-2.9).
- **FR-006**: An adult MUST be able to turn "Keep it up to date" on and off for their latest spreadsheet; while on, Homi MUST refresh that same spreadsheet once a night, rewriting only Homi's own tabs (AC-3.1–3.5, AC-3.8, AC-3.9).
- **FR-007**: Homi MUST show, on the export screen, the connected Google account, the latest spreadsheet's link, when it was last updated and whether that worked (AC-1.2, AC-3.7).
- **FR-008**: When a refresh can't work because the spreadsheet or access is gone, Homi MUST stop, turn "Keep it up to date" off and notify the adult once; when Google is only unavailable, it MUST retry nightly and notify after 3 failed nights (AC-4.1–4.3).
- **FR-009**: The new notification type MUST follow spec 008's rules: listed in personal notification settings, kept in the notification list (AC-4.4).
- **FR-010**: The delete-house screen MUST offer exporting first, without blocking the delete (AC-5.1); a deleted house's spreadsheets MUST no longer be refreshed (AC-5.2).
- **FR-011**: Only the house's adults MAY export or keep a copy up to date, only their own house's money, only into their own Drive (AC-6.1).
- **FR-012**: Homi's access to an adult's Drive MUST be kept secret, used only for that adult's own exports and refreshes, never shown, logged or sent to a browser, and MUST be forgotten when the adult disconnects, leaves, is removed or erases their account (AC-6.3–6.6).
- **FR-013**: Everything in this spec MUST be behind a new release switch, off in production until the owner turns it on (AC-6.7).
- **FR-014**: The privacy page MUST describe the Drive access and what's exported (AC-6.8).
- **FR-015**: All of it MUST work at phone size and on a laptop window, in Hebrew and English, with Homi's usual accessibility.

### Key Entities

- **Drive connection**: one adult's permission for Homi to create and update its own files in that adult's Google Drive; which Google account it is; when it was made. Belongs to the adult in their house; secret.
- **Exported spreadsheet**: a spreadsheet Homi made for an adult: its address in Google, the house, the adult, when it was made, whether it is the one kept up to date, when it was last updated and whether that worked, and how many nights in a row it failed.
- **Export run**: one export or refresh: who, which spreadsheet, when it started and finished, and the result; kept for the export screen and for support.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Over the automated tests, every exported month's totals equal Homi's month to the agora, for every month of the seeded house (income, expenses, what's left, each category, must vs. nice-to-have).
- **SC-002**: An adult goes from opening the export screen to an open spreadsheet in under 2 minutes, Google's permission screen included; for a house with 3 years of money, "Export now" finishes in under 1 minute.
- **SC-003**: With "Keep it up to date" on, the spreadsheet reflects every change made in Homi up to midnight of the night before, every morning.
- **SC-004**: A copy that can't be updated never fails silently: over the automated tests, every lost-access or deleted-spreadsheet case notifies the adult on the first failed night, and every temporary failure by the third.
- **SC-005**: The isolation tests prove zero cross-house, kid or outsider access to exports, and that Homi's stored Drive access never reaches a browser or a log.
- **SC-006**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.

## Out of Scope

- Tasks, events, shopping lists and documents in the export (owner, 2026-12-22).
- Importing sheets into Homi (phase 2, item 3), and changes made in the spreadsheet flowing back into Homi.
- A file download (Excel or CSV) instead of Google Sheets.
- Exporting a chosen range of months (owner, 2026-12-22: every month).
- Sharing the spreadsheet from inside Homi; the adult shares it from Google like any of their files.
- Google Calendar sync (phase 2, item 2), even though it also uses the adult's Google account.

## Assumptions

- The adult may connect a Google account other than the one they sign in to Homi with; Homi asks Google separately for Drive access, so signing in alone never grants it.
- Google's permission to "use only the files this app creates" needs no special review by Google for a published app, so it fits the free tier and the app already published on 2026-12-09; the plan confirms this before building.
- Google's spreadsheet service is free within its usage limits, which a few houses' nightly refreshes stay far inside; the plan records it as a new external service in the decision log, as the constitution requires.
- "Every month with data" starts at the house's first month with any expense, income or recurring bill payment, and ends at the current month; future months aren't exported.
- Amounts follow Homi's rules: shekels only, to the agora, refunds in the expense's month, final cost used in totals.
- The nightly refresh uses the existing hourly jobs (spec 008), like other scheduled work.
- The release switch is named `export`.
