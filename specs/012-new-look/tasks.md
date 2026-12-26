---
description: "Tasks for spec 012 — A new look for Homi"
---

# Tasks: A new look for Homi

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/look.md](contracts/look.md), [contracts/summary-cards.md](contracts/summary-cards.md), [contracts/ui-components.md](contracts/ui-components.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion appears in the name of at least one automated test, with the spec number first: `"012 AC-3.4 the bars run from 07:00 to 22:00"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- One manual-only exception, declared in T014: the speed over the real network.
- Tests of specs 001–011 change only where they check a colour, a typeface or a layout this spec changes (AC-6.4). Each pull request lists the ones it changed.

**Organization**: one task = one pull request on branch `012-new-look/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks`. Tasks follow the plan's build order. User Story 6 (nothing else changes) is built into every task and checked across everything in T014.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; another task does the rest. The test it adds already carries the criterion's id.

**Release switch** (`look`):
- Only `getDesign()` reads it. Pages and components ask `getDesign()` or `useDesign()`, never the switch.
- Off, or without a row, production shows today's design. Locally and on previews the new look is always on, unless the cookie `homi-design=current` is set (research R3).

**In every task**:
- Old classes stay as they are; new ones carry `look:`. Mind the two traps in research R1: `look:p-3` also beats `lg:p-4`, and an old `hover:` beats a plain `look:`.
- Hebrew and English, light and dark, 320 px to a computer. Start and end only.
- Each new or changed `@/ui` piece is shown in the gallery and listed in docs/architecture/ui-components.md, with a change-log line.

**Working beside spec 011 (the export)**:
- **Say which spec a batch is for**: `/batch-tasks specs/012-new-look` or `/batch-tasks specs/011-sheets-export`. Without a folder it takes the newest spec with open tasks, which is this one.
- T001–T011 have no migration, so they can be open at the same time as the export's pull requests. T012 can't (research R9).
- The same files change in both: `messages/*.json`, `src/lib/release-switches.ts`, `playwright.config.ts`, `money/settings/page.tsx`, and the profile and house settings screens. Whichever merges second is updated from `main` first.
- From T001 on, the export's previews show the new look too, half finished. Production doesn't.

**Owner first**: nothing until T014, when you turn on `look` in production. T015 needs your agreement, two weeks later.

**How to read a task**: the checklist line says what and where. The indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist. `(shell)/` stands for `src/app/(app)/(shell)/`.

---

## Phase 1: Setup

No setup task. The plan (PR #157) and this list are the setup. No new package (plan, Technical Context).

---

## Phase 2: Foundational (the two looks, the pieces, the frame, the card)

**Purpose**: everything the screens are drawn with. After it, every screen already has the new colours, corners and typeface on a preview; the screens' own layouts follow.

**Independent test**: in `/dev/ui`, every component in both looks and both modes, in Hebrew and English. Production looks as before.

- [x] T001 [US1] Add the two looks, `getDesign()`, Google Sans and the `look:` prefix, and run the browser tests in both designs, in src/lib/look.ts and src/ui/tokens.css
  - **Blocked by**: none
  - **Covers**: AC-1.2, AC-1.3 (typeface part), AC-4.4 (switches part), AC-6.1 (part), AC-6.4 (part)
  - **Files**:
    - src/lib/look.ts, src/lib/design-cookie.ts, src/ui/looks.ts, src/ui/DesignProvider.tsx (new, + tests);
    - src/lib/release-switches.ts (`FEATURES` gains `"look"`), tests/integration/release.test.ts;
    - src/ui/tokens.css, src/app/globals.css, src/ui/fonts.ts, src/ui/theme.ts, src/ui/index.ts, src/ui/contrast.test.ts, src/ui/theme.test.ts;
    - src/app/layout.tsx;
    - src/lib/gallery-preview.ts, src/app/dev/ui/GallerySwitches.tsx, src/app/dev/ui/page.tsx, a route under src/app/dev/ui/ that sets and clears the cookie;
    - playwright.config.ts, tests/e2e/helpers.ts, tests/e2e/look/looks.spec.ts (new);
    - tests/e2e/ theme, gallery, manifest, profile and house-settings specs (expected colours from the project's design; home and create-house pass in both as they are); documents, headers, sign-in and renewals specs (they clear cookies mid-test);
    - messages/he.json and messages/en.json (the gallery's words), README.md, docs/architecture/architecture.md, docs/architecture/ui-components.md.
  - **Acceptance criteria**:
    - `getDesign()` follows [contracts/look.md](contracts/look.md), "Which design shows", in that order, once per request, with no extra database trip. Every house is Ocean until T013.
    - The gallery's `look` parameter and the cookie are ignored in production, and the route that sets the cookie doesn't exist there.
    - `<html>` has `data-look` only for a look and `data-palette` only for today's design. If both are there (House settings previews an accent colour that way), the look's colours win.
    - Colours, corners and type sizes are exactly the tables in contracts/look.md. The six palettes and today's values don't change.
    - Google Sans is served from Homi's own address, with its preloading off until T014 (research R7).
    - Playwright: `phone-ios-he`, `phone-android-en` and `desktop-he` run in the new look; `phone-ios-en`, `phone-android-he` and `desktop-en` in today's design, through `storageState`. A helper says which design a project runs in, and another clears cookies but keeps the design's.
    - `look` has no switch row until T012. The two checks in release.test.ts that every feature has a row name it as their one exception, which T012 removes.
    - Until T013, choosing an accent colour on a preview is saved but doesn't show, because the look's colours win.
  - **Tests**:
    - Unit "012 AC-1.2 every text and outline passes the contrast in both looks and both modes", reading tokens.css itself, with every pair listed in contracts/look.md, "Checked automatically".
    - Unit "012 AC-6.1 with the switch off or unreadable, production shows today's design with the house's accent colour"; the other rows of the table; an unknown look is Ocean.
    - Unit: `src/ui/looks.ts` and the `[data-look]` blocks list the same looks.
    - E2E "012 AC-1.3 both languages use Google Sans, and no request leaves Homi's address".
    - E2E "012 AC-4.4 the gallery shows either look, in either mode and language, or today's design".
    - E2E "012 AC-6.4 with the design cookie, today's design shows, and clearing it brings the new look back".
    - Production e2e "012 AC-6.1 the cookie and the gallery's address change nothing in production".
  - **How to test manually** (preview link):
    1. Open `/dev/ui`. Go through Ocean and Night blue, light and dark: compare the colours with the mockups. This is where you approve the exact colours.
    2. Switch to English: same typeface, mirrored.
    3. Choose "current": today's design, with its six colours.
    4. Use "Show today's design on this preview", then open Today: as it was. "Show the new look" brings it back.
    5. Open production: nothing changed.

- [x] T002 [US4] Restyle the basic pieces in src/ui/components/, with `RowList`
  - **Blocked by**: T001
  - **Covers**: AC-1.4, AC-1.5, AC-4.1 (component part), AC-4.2 (component part), AC-4.3, AC-4.4 (component part)
  - **Files**:
    - src/ui/components/RowList.tsx (new, + test);
    - src/ui/components/ Button, IconButton, Card, CenteredCard, ChecklistCard, Chip, SegmentedControl, Input, TextArea, Select, Combobox, AmountInput, Checkbox, ColorPicker, CategoryPicker, EmojiPicker, PalettePicker, PhotoPicker, PhotoGrid, CoverPhoto, Dialog, BottomSheet, Toast, EmptyState, Steps, Avatar, Loader, MemberRow, TaskRow, EventRow, DocumentRow, FileRow, MoneyRow, NotificationRow, ShoppingItemRow (and their tests);
    - src/ui/primitives/ where a style lives there; src/ui/index.ts;
    - src/ui/components/row-styles.ts (new, what the rows share);
    - src/app/dev/ui/sections/, tests/e2e/look/components.spec.ts (new), tests/e2e/gallery.spec.ts, tests/e2e/gallery-checks.ts (new, what the gallery's tests share);
    - docs/architecture/ui-components.md.
  - **Acceptance criteria**:
    - Each piece changes as [contracts/ui-components.md](contracts/ui-components.md), "Changed, in the new look only", says. Props stay as they are.
    - Every row still shows every fact it shows today.
    - `RowList` draws a list's rows: a line between them today (or none, with `lines={false}`), 12 px in the new look.
    - Success, warning, danger and info keep their colour and their words. Must stays green, nice-to-have red.
    - Focus, pressed, chosen, busy and unavailable each look different, and everything that can be pressed is at least 44 × 44.
  - **Tests**:
    - Component tests per changed piece, in both designs where the content differs.
    - E2E "012 AC-1.4 a message's colour isn't the look's, and its words say what it means".
    - E2E "012 AC-1.5 member and category colours are the stored ones in both looks, and initials are readable".
    - E2E "012 AC-4.1 the main button is the only solid one, and deleting is red".
    - E2E "012 AC-4.2 rows are separated by space, with every fact they had".
    - E2E "012 AC-4.3 everything pressable is 44 × 44 and shows focus, chosen, busy and unavailable".
    - E2E "012 AC-4.4 every component is in the gallery in both looks", with the accessibility checks in each look.
    - E2E "012 FR-015 at 320 px no component sticks out sideways".
  - **How to test manually** (preview link):
    1. In `/dev/ui`, look through the buttons, cards, fields, chips and rows in both looks: rounded, no outlines on cards, outlined fields.
    2. Press Tab through a few: the focus ring always shows.
    3. Open the dialog, the bottom sheet and a message.
    4. At 320 px, in Hebrew and in English, nothing is cut or overlaps.
    5. Choose "current": every piece looks as it does today.

- [x] T003 [US5] Restyle the menu, sidebar, top bar, "+" and section bars, and style the error and "not found" pages, in src/ui/components/NavList.tsx
  - **Blocked by**: T002
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.4
  - **Files**:
    - src/ui/components/ NavDrawer, NavList, SideNav, TopBar, NotificationBell, QuickAddButton, SectionTabs, PageBody;
    - (shell)/navigation.ts (`NavEntry` gains `size`) and navigation.test.ts, (shell)/ShellClient.tsx, (shell)/layout.tsx;
    - src/app/error.tsx, src/app/not-found.tsx;
    - src/ui/tokens.css, src/app/globals.css, src/ui/contrast.test.ts (`on-hero`, `hero-soft`; the big number's sizes renamed `text-summary…`), contracts/look.md;
    - src/app/dev/ui/sections/ShellSection.tsx (its sample menu is `NAV_ENTRIES`), tests/e2e/look/frame.spec.ts (new; runs on computers too, playwright.config.ts), tests/e2e/shell/components.spec.ts, tests/e2e/errors.spec.ts;
    - docs/architecture/ui-components.md.
  - **Acceptance criteria**:
    - The panel and the sidebar are as contracts/ui-components.md says; the order is `NAV_ENTRIES`', unchanged. Today, Tasks, Money and Shopping are large.
    - Spec 006's behaviour is untouched: opening, closing, swiping, focus, Back, room for "+", and where "+" is hidden.
    - The section bar scrolls sideways when it doesn't fit, with the current section in view and every full name there.
    - The error and "not found" pages use the shared pieces in the new look and stay unstyled today. src/app/global-error.tsx stays as it is: it shows only when the root layout itself fails, so it can't know which design is on.
  - **Tests**:
    - E2E "012 AC-5.1 the menu lists the same items in the same order, four of them large, the current one marked".
    - E2E "012 AC-5.2 the sidebar has the same items, with Add at its top".
    - E2E "012 AC-5.3 the menu, focus, Back and + work as before": spec 006's shell tests, passing in both designs.
    - E2E "012 AC-5.4 every section is one tap away, with its full name, at 320 px".
    - E2E: the error and "not found" pages show their words and their button in both designs.
  - **How to test manually** (preview link):
    1. At phone size, open the menu: a rounded panel in the look's colour, with four large items. Open each item.
    2. Close it with the button, with Esc and by tapping beside it.
    3. At laptop size: the sidebar, with "+ Add" at its top. Add something.
    4. In Money at 320 px, scroll the section bar and open every section.
    5. Open an address that doesn't exist: "Page not found", in the new design.

- [x] T004 [US3] Add `SummaryCard`, `SummaryBars` and `HeroPanel` in src/ui/components/
  - **Blocked by**: T001
  - **Covers**: AC-3.7, AC-4.4 (their part)
  - **Files**:
    - src/ui/components/SummaryCard.tsx, SummaryBars.tsx, HeroPanel.tsx (new, + tests);
    - src/ui/components/PeriodSwitcher.tsx, AmountInput.tsx (their colours inside `HeroPanel`), Avatar.tsx (`ring`), Input.tsx (its error on the panel), src/ui/hatch.ts, src/ui/member-colors.ts and src/app/globals.css (the lighter bar colours, research R5), src/ui/tokens.css, src/ui/contrast.test.ts;
    - src/ui/index.ts, src/app/dev/ui/sections/SummarySection.tsx (new), src/app/dev/ui/page.tsx, messages/*.json, tests/e2e/look/summary.spec.ts (new), tests/e2e/gallery-checks.ts;
    - docs/architecture/ui-components.md.
  - **Acceptance criteria**:
    - Props and behaviour as contracts/ui-components.md, "New". With `href` the whole card is one link named by its sentence; without it, the sentence is text for screen readers.
    - The number gets smaller as it gets longer, from 64 px to 36 px, and never wraps or is cut.
    - A title takes up to two lines, then "…". A name somebody typed keeps its own direction.
    - The bars run from the right in Hebrew, don't move, and are hidden from screen readers.
    - The gallery shows a card of each kind, a very long title, ₪1,234,567.89 and an over-budget chip.
  - **Tests**:
    - Component "012 AC-3.7 the card reads one sentence, and the bars are hidden from screen readers".
    - Component: the three kinds of bars draw the counts they're given; a share at 0, at 1% and at 100%.
    - E2E at 320 px and at 200% zoom: ₪1,234,567.89 and the long title fit; with reduced motion nothing moves.
    - E2E "012 AC-4.4 the summary cards are in the gallery in both looks and modes", with the accessibility checks.
  - **How to test manually** (preview link):
    1. In `/dev/ui`, find the summary cards. Look at them in both looks and both modes.
    2. In Hebrew the bars run from the right, in English from the left.
    3. At 320 px, and at 200% zoom, the big amount and the long title still fit.
    4. Tab to the card that's a link: the ring shows around the whole card.

---

## Phase 3: User Story 3 — the main screens (Priority: P1)

**Goal**: each main screen opens with its answer, and its lists are calmer.

**Independent test**: in the seeded house, on each screen in the spec's table, the big number equals the list or total under it (SC-005).

**For each summary function**: it's pure, takes what the page already read and "now", returns `null` when there's no card, and has unit tests for the week's edges, midnight and the house's time zone where it uses dates. Its words are in `messages/*.json` under `summary`. The card shows only in the new look.

- [x] T005 [US3] Restyle Today with its summary card and live countdown, in src/app/(app)/(shell)/summary/today.ts
  - **Blocked by**: T002, T003, T004
  - **Covers**: AC-3.1 (Today), AC-3.2 (Today), AC-3.3, AC-3.4, AC-3.6 (Today), AC-3.8 (Today), AC-6.5
  - **Files**:
    - (shell)/summary/today.ts, people.ts, TodaySummary.tsx (new, + today.test.ts);
    - src/ui/components/ListSection.tsx (new: a list with its heading, on a card in the new look), RowList.tsx, SummaryCard.tsx, TextLink.tsx, ChecklistCard.tsx, PageBody.tsx, src/app/dev/ui/sections/RowListSection.tsx;
    - (shell)/tasks/AnswerButtons.tsx, money/bills/PaidButton.tsx; tests/e2e/fixtures.ts, tests/e2e/house-clock.ts;
    - (shell)/page.tsx, TodaySection.tsx, TodayWaiting.tsx, TodayOpenPool.tsx, TodayShopping.tsx, shopping/GoingSign.tsx, money/bills/WaitingBills.tsx, money/bills/NeedPayer.tsx;
    - messages/he.json, messages/en.json, tests/e2e/look/today.spec.ts (new);
    - docs/product/ui-ux.md (Today), docs/pre-production-checks.md.
    - Unchanged: TodayItems.tsx, TodayComingUp.tsx, TodayRenewals.tsx and TodayBudget.tsx (TodaySection and the rows restyle them).
  - **Acceptance criteria**:
    - The card follows [contracts/summary-cards.md](contracts/summary-cards.md), "Today", only while `tasks` is released.
    - It comes after the house's card and before "Waiting for my answer". The cover photo, emoji, name, all nine sections, their order and their columns stay.
    - The first paint uses the server's "now". It redraws each minute and on returning to the tab, moves on to the next thing without a request, and asks the server again only if the house's day has changed: once online, then each minute until the new day is here, five times at most.
    - `TodayWaiting.tsx` uses `RowList` instead of its own line.
  - **Tests**:
    - Unit "012 AC-3.3 within 60 minutes it shows the minutes, later the start time, and after the last one how many other things".
    - Unit "012 AC-3.4 the bars run from 07:00 to 22:00, longer when something is outside, with the current half hour marked"; two things at once; "+1"; no end time; both clock changes.
    - Unit "012 AC-3.6 with nothing today there's no card".
    - E2E "012 AC-3.1 Today opens with the next thing", "012 AC-3.2 it's the first timed thing in the list below that hasn't started".
    - E2E "012 AC-3.3 the minutes go down and the card moves on, without a reload" (with the browser's clock moved).
    - E2E "012 AC-3.8 tapping the card opens the thing".
    - E2E "012 AC-6.5 the photo, emoji, name and nine sections are there, in order, on phones and on computers".
  - **How to test manually** (preview link):
    1. Add an appointment starting in about 5 minutes. The card shows the minutes, and they go down by themselves.
    2. Its bar has the member's colour (a lighter shade) and the current half hour is marked. Tap the card: the appointment opens.
    3. Wait until it starts: the card moves on without a reload.
    4. The house's photo, emoji and name are above the card, and "Waiting for my answer" is below it. The other sections are as before.
    5. At laptop size, the two columns hold what they held.
    6. As House B, with nothing today: no card.
    7. (No checkbox.) Added to pre-production checks: the minutes are right after the phone was locked for a while.

- [x] T006 [US3] Restyle Money with its summary card, two tiles, charts and lists, in src/app/(app)/(shell)/summary/money.ts
  - **Blocked by**: T002, T003, T004
  - **Covers**: AC-1.7, AC-3.1 (Money), AC-3.2 (Money), AC-3.5, AC-3.6 (Money), AC-3.9 (amount part), AC-4.5
  - **Files**:
    - (shell)/summary/money.ts, MoneySummary.tsx (new, + money.test.ts);
    - (shell)/money/page.tsx, (shell)/money/dashboard/ (SummaryTiles, Stores, BudgetBars, CategoryPie, Comparison, MustShare, Tags, Trend, Upcoming), money/bills/, money/income/, money/tags/, money/year/page.tsx, money/categories/[id]/page.tsx, money/settings/budgets/BudgetsList.tsx, money/expenses/ExpenseForm.tsx;
    - src/ui/components/ RowEmoji.tsx (new), ListSection.tsx, MoneyRow.tsx, SummaryTiles (`expenses` optional), PieChart, TrendChart, ComparisonBars (and their tests);
    - messages/he.json, messages/en.json, tests/e2e/look/money.spec.ts (new), tests/e2e/money-dashboard.spec.ts and money-summary.spec.ts (the expenses are read from the card in the new look);
    - docs/architecture/ui-components.md.
    - Unchanged: EmptyMonth.tsx, ShareBar, ProgressBar and ChartTable (the tokens and their card restyle them).
  - **Acceptance criteria**:
    - The card follows contracts/summary-cards.md, "Money, the month": under the month switcher, above everything else, on phones and on computers.
    - Two tiles under it, income and income minus expenses, with "Includes estimates" where it was. Today's design keeps its three tiles.
    - The card says "left in budgets" in full. The over-budget words sit in the light danger chip.
    - The expense form's amount sits in `HeroPanel` and keeps its label, keypad, errors and focus.
    - Charts change only colours and corners. Their tables, links and hatching stay.
    - `Stores.tsx` and `BudgetsList.tsx` use `RowList` or shared pieces instead of their own styles.
  - **Tests**:
    - Unit "012 AC-3.5 the bars and what's left count budgeted categories only; without budgets there's the number alone"; 0%, 1 agora spent, 99%, 100% and over.
    - Unit "012 AC-3.6 an empty month has no card".
    - E2E "012 AC-3.1 Money opens with the month's expenses", "012 AC-3.2 the number equals the category chart's total, and what's left equals Budgets, to the agora" (the seeded house, three months).
    - E2E "012 AC-1.7 expected and estimated money is hatched and labelled, on the card and in the charts".
    - E2E "012 AC-3.9 the new expense's amount is on the coloured card, and saving works as before".
    - E2E "012 AC-4.5 every chart's numbers are readable as text".
  - **How to test manually** (preview link):
    1. Open Money. The big number equals the total of the category chart; "left in budgets" equals the Budgets part.
    2. Move to a month without budgets: the number, without bars. To an empty month: "Nothing in this month yet", without a card.
    3. Filter by a category: the list changes, the card doesn't.
    4. Estimated amounts are hatched. "Must" is green, "nice-to-have" red.
    5. Add an expense: the amount is on the coloured card. Save, then undo.
    6. Open bills, income, tags, the year and Budgets: new design, same content.

- [x] T007 [US3] Restyle Tasks and the calendar with "My tasks"' summary card, in src/app/(app)/(shell)/summary/tasks.ts
  - **Blocked by**: T002, T003, T004
  - **Covers**: AC-3.1 (Tasks), AC-3.2 (Tasks), AC-3.6 (Tasks), AC-3.9 (calendar part)
  - **Files**:
    - (shell)/summary/tasks.ts, TasksSummary.tsx (new, + tasks.test.ts);
    - (shell)/tasks/page.tsx, tasks/calendar/page.tsx, tasks/[id]/page.tsx, tasks/[id]/Comments.tsx, tasks/Photos.tsx, tasks/TaskFilters.tsx, tasks/deleted/page.tsx;
    - src/ui/components/ CalendarWeek, CalendarMonth, calendar-entry (and their tests);
    - messages/he.json, messages/en.json, tests/e2e/look/tasks.spec.ts (new).
  - **Acceptance criteria**:
    - The card follows contracts/summary-cards.md, "Tasks", on "My tasks" only. A task in both lists counts once.
    - The calendar's week or month switcher sits in `HeroPanel`, with "Today" and the same links.
    - Calendar items keep their colours, times, "Open", fading and "+N more".
    - `tasks/page.tsx` uses `RowList` instead of its own line.
  - **Tests**:
    - Unit "012 AC-3.2 it counts the listed tasks due Sunday to Saturday"; at most four blocks a day with the number exact; Saturday night in the house's time zone.
    - Unit "012 AC-3.6 with nothing due this week there's no card".
    - E2E "012 AC-3.1 My tasks opens with this week's count, and the other lists have no card".
    - E2E "012 AC-3.9 the calendar's week and month are on the coloured card and move as before".
  - **How to test manually** (preview link):
    1. In My tasks, count the tasks due this week (Sunday to Saturday), the ones waiting for your answer included: the same number.
    2. The seven columns match the days, with today marked.
    3. Accept one, decline one, take one from the open pool.
    4. Open pool, All tasks and Done have no card; filters work.
    5. In the calendar, move between weeks and months and open an item.

- [x] T008 [US3] Restyle Shopping and shopping mode with the list's summary card, in src/app/(app)/(shell)/summary/shopping.ts
  - **Blocked by**: T002, T003, T004
  - **Covers**: AC-3.1 (Shopping), AC-3.2 (Shopping), AC-3.6 (Shopping)
  - **Files**:
    - (shell)/summary/shopping.ts, ShoppingSummary.tsx (new, + shopping.test.ts);
    - (shell)/shopping/GoingSign.tsx, shopping/lists/[id]/page.tsx, load.ts, ListView.tsx, shop/page.tsx, shop/ShopView.tsx, finish/page.tsx, shopping/history/page.tsx, shopping/trips/[id]/page.tsx, shopping/settings/page.tsx, shopping/lists/[id]/settings/page.tsx;
    - src/ui/components/TotalRow.tsx (new), ListSection.tsx, RowList.tsx, src/app/dev/ui/sections/RowListSection.tsx;
    - messages/he.json, messages/en.json, tests/e2e/look/shopping.spec.ts (new).
    - Unchanged: shopping/page.tsx and ListCard.tsx (their cards were already the new look's after T002). finish/FinishForm.tsx goes with the other forms, in T010.
  - **Acceptance criteria**:
    - The card follows contracts/summary-cards.md, "A shopping list". In the new look it takes the place of the line with the count, and a change is still announced to screen readers.
    - In shopping mode it follows ticks at once and goes back if one isn't saved, like the list.
    - Who is going shopping is in the existing words, on the card instead of on a line of its own; an empty list has no card, so the line stays there. "I'm going shopping", "Not going after all", and who may finish don't change.
    - `ShopView.tsx` and `trips/[id]/page.tsx` use shared pieces instead of their own lines.
  - **Tests**:
    - Unit "012 AC-3.2 the number is the list's item count; in shopping mode it's the cart out of all"; 1, 20, 21 and 60 items.
    - Unit "012 AC-3.6 an empty list has no card".
    - E2E "012 AC-3.1 a list opens with how many items it has".
    - E2E "012 AC-3.2 ticking an item moves the count at once, and back if it isn't saved".
  - **How to test manually** (preview link):
    1. Open a list: the number equals the items on it. Add one: it goes up.
    2. Open shopping mode and tick two: "2 of …" and the bars, at once.
    3. Say you're going shopping: the other adult's screen says so.
    4. Finish the trip and open it in the history: the total is there.
    5. Open an empty list: no card, and the usual empty message.

- [x] T009 [US3] Restyle Events, Documents and Notifications, with the first two's summary cards, in src/app/(app)/(shell)/summary/events.ts and documents.ts
  - **Blocked by**: T002, T003, T004
  - **Covers**: AC-3.1 (Events and Documents), AC-3.2 (Events and Documents), AC-3.6 (Events and Documents), AC-3.8 (Events and Documents), AC-1.1 (Notifications)
  - **Files**:
    - (shell)/summary/events.ts, EventsSummary.tsx, documents.ts, DocumentsSummary.tsx (new, + tests);
    - (shell)/events/page.tsx, events/[id]/page.tsx, documents/page.tsx, documents/DocumentsList.tsx, documents/DocumentFilters.tsx, documents/FileField.tsx, documents/[id]/page.tsx, notifications/page.tsx;
    - src/lib/format.ts (`formatWeekday`, + test), tasks/calendar/page.tsx (uses it), src/ui/components/SummaryCard.tsx (a time or dates run in the page's direction), tests/e2e/documents.spec.ts;
    - Unchanged: events/deleted/page.tsx, documents/deleted/page.tsx and NotificationRow.tsx (already the new look's after T002).
    - messages/he.json, messages/en.json, tests/e2e/look/events-documents.spec.ts (new).
  - **Acceptance criteria**:
    - The cards follow contracts/summary-cards.md, "Events, Upcoming" and "Documents". Documents' card is under the filters and follows them.
    - From 1024 px, a document open beside the list doesn't draw the card twice.
    - `notifications/page.tsx` uses `RowList`. Unread ones are still marked in words, not by colour alone.
    - No buttons are added to the notification list (spec, Assumptions).
  - **Tests**:
    - Unit "012 AC-3.2 the next event is the first that hasn't started"; under way, all-day today, a range.
    - Unit "012 AC-3.2 the document is the first in Renew soon, with its days left"; the day itself; the bars at each end of the lead days.
    - Unit "012 AC-3.6 without an upcoming event, or anything in Renew soon, there's no card".
    - E2E "012 AC-3.1 Events and Documents open with their card".
    - E2E "012 AC-3.8 tapping the card opens the event, and the document".
    - E2E "012 AC-1.1 each notification is a card, and an unread one says so in words".
  - **How to test manually** (preview link):
    1. Events: the card is the next event that hasn't started. Tap it: it opens. "Past" has no card.
    2. Documents: the card is the first one in "Renew soon", with the same number of days. Tap it.
    3. Filter by a member: the card follows, or disappears.
    4. Open a document with a file and an event with photos.
    5. Notifications: unread ones are marked; tap one, then "Mark all as read".

---

## Phase 4: User Stories 1 and 4 — everywhere else

**Goal**: no screen is left in the old design.

**Independent test**: walk through every setting, form and visitor's screen on a preview.

- [x] T010 [US4] Restyle the other signed-in screens: settings, members, profile, guided setup and every form, in src/app/(app)/
  - **Blocked by**: T002, T003
  - **Covers**: AC-1.1 (signed-in part), AC-4.1, AC-4.2
  - **Files**:
    - (shell)/settings/house/ and settings/house/notifications/, members/, profile/ (ChoiceButton.tsx included) and profile/notifications/, money/settings/, money/tags/;
    - the forms: tasks/TaskForm.tsx, tasks/RepeatFields.tsx, tasks/ReminderField.tsx, events/EventForm.tsx, documents/DocumentForm.tsx, money/bills/BillForm.tsx, money/bills/[id]/, money/income/IncomeForm.tsx, money/refunds/RefundForm.tsx, shopping/lists/new/, shopping/quick/new/, shopping/add/, shopping/lists/[id]/finish/FinishForm.tsx;
    - src/app/(app)/setup/, src/app/(app)/(shell)/loading.tsx, src/app/(app)/setup/loading.tsx;
    - tests/e2e/look/screens.spec.ts (new).
  - **As built**: most of these screens already took the new look from the shared pieces (T002–T009), so only these files changed:
    - members/page.tsx and profile/notifications/QuietPeriods.tsx: their rows are a `RowList`, 12 px apart;
    - profile/page.tsx: language and light or dark mode each sit on a card, like the rest of the screen;
    - money/settings/categories/page.tsx: a `RowList` on the page itself, not on a card, because beside its three buttons a name needs the whole width at 320 px;
    - money/bills/[id]/page.tsx and its [month]/page.tsx: the bill's documents are a `RowList`, and a payment has a quiet heading, like the bill's own page. Cards that explain a setting in quiet text keep their strong heading, so the two can be told apart.
  - **Acceptance criteria**:
    - Each card and form has at most one solid button; the others are quiet, and deleting is red. No button is removed or renamed.
    - Every field, hint, error and unsaved-changes warning is where it was.
    - The accent colour's picker stays in House settings until T013.
  - **Tests**:
    - E2E "012 AC-1.1 the signed-in screens use the look's colours, typeface and cards" (a list of addresses that T014 completes).
    - E2E "012 AC-4.1 no card or form on these screens has two solid buttons".
    - E2E "012 AC-4.2 settings and members rows keep every fact".
    - The existing form tests of specs 002–010 pass in both designs.
  - **How to test manually** (preview link):
    1. Open House settings, Members, a member, Profile and both notification settings.
    2. Change your language and your light or dark mode in Profile.
    3. Add and edit a task, an event, a bill, an income and a document: one solid button on each form. Leave a form half filled: it still warns.
    4. Leave a required field empty: the error shows in red, under its field.
    5. As a newcomer, go through the guided setup.

- [x] T011 [US1] Restyle the visitors' screens, the phone's bar colour and the installed app's loading colour, in src/app/(public)/ and src/app/(auth)/
  - **Blocked by**: T002
  - **Covers**: AC-1.6 (screens part)
  - **Files**:
    - src/app/(public)/welcome/page.tsx, privacy/page.tsx, terms/page.tsx, src/app/(auth)/sign-in/, src/app/join/, src/app/new-house/, src/app/no-house/;
    - src/app/layout.tsx (`generateViewport`), src/app/manifest.ts, src/ui/theme.ts, src/ui/theme.test.ts;
    - tests/e2e/look/visitors.spec.ts (new), tests/e2e/manifest.spec.ts, tests/e2e/public-pages.spec.ts;
    - docs/product/ui-ux.md (Brand), docs/pre-production-checks.md.
  - **As built**: the pages themselves needed no change, because everything on them is a shared piece that T001 and T002 already restyled; `generateViewport`, theme.ts and its test were done in T001. What's new is manifest.ts, now made for each request so that it follows the switch, and the tests. In production, signed-out people keep today's colours until T013 lets the app read the switch for them.
  - **Acceptance criteria**:
    - These screens are Ocean in the device's mode, for signed-out people and for signed-in people without a house.
    - The phone's bar has the page's background in each look and mode. The manifest's colours are Ocean's light background in the new look and white in today's.
    - The logo's drawing and the app icon don't change. Inside the app the mark takes `accent`; the word "Homi" beside it is text, so it's in Google Sans Bold.
    - Every word on the homepage, privacy and terms stays.
  - **Tests**:
    - E2E "012 AC-1.6 every visitor's screen is in Ocean, in the device's mode".
    - Unit: each look's bar colours equal its `--background` in tokens.css.
    - E2E: the manifest's colours in each design.
  - **How to test manually** (preview link):
    1. Sign out. Open the homepage, sign-in, privacy and terms, in Hebrew and English.
    2. In dev tools, switch "prefers-color-scheme" to dark: they follow.
    3. As a login without a house, open "no house", "Create a house" and "Join a house".
    4. Open an invite link.
    5. (No checkbox.) Added to pre-production checks: the installed app's bar and loading screen in the new look. A phone may keep the old loading colour until the app is installed again.

---

## Phase 5: User Stories 2 and 6 — choosing the look, and the release

**Goal**: a house chooses its look, and the owner switches everything on at once.

**Independent test**: with `look` off, a production build shows today's design; on, the new one everywhere; off again, today's design with the old accent colour.

- [x] T012 [US2] Add the house's look, the `look` switch, the visitors' read rule and the new create-house function, in supabase/migrations/0044_house_look.sql
  - **Blocked by**: every open pull request that has a migration (research R9). No code of T001–T011.
  - **Covers**: AC-2.4 (database part), AC-2.5 (database part), AC-6.2 (database part)
  - **Files**:
    - supabase/migrations/0044_house_look.sql, supabase/tests/house_look.test.sql (new), supabase/tests/identity.test.sql (the list of columns);
    - src/lib/db/types.ts (regenerated with `npm run db:types`);
    - tests/integration/release.test.ts (T001's exception goes; `look` is off);
    - docs/architecture/data-model.md; specs/011-sheets-export/tasks.md only if this takes a number it names.
  - **Acceptance criteria**:
    - `identity.houses.look` as in [data-model.md](data-model.md), "identity.houses", with its update grant. `identity.houses.accent_palette` isn't touched.
    - A second `identity.create_house` that takes the look, with the same checks; the five-argument one still works.
    - `platform.release_switches`: the row `look`, off, and a rule that lets `anon` read only that row's `feature` and `enabled_in_production`.
    - Nothing in the app reads any of it yet (research R4).
  - **Tests**:
    - pgTAP "012 AC-2.4 a house from before is on ocean, whatever its accent colour".
    - pgTAP "012 AC-2.5", one test each: an adult of the house can change its look, without being an admin; another house's adult, someone without a house and a visitor can't; a kid has no login, so it's tried as in 002's tests.
    - pgTAP "012 AC-6.2 a visitor reads the look switch and no other, and can't change it".
    - pgTAP: any other value is refused; both create_house versions refuse what they refused; the change is in the audit log.
  - **How to test manually**:
    1. `npm run db:reset && npm run test:db`: passes.
    2. On the preview link, open Today and create a house as a newcomer: as before.
    3. (No checkbox, after merging.) In the production dashboard, `release_switches` has a row `look`, off. Leave it off.

- [x] T013 [US2] Let the house choose its look, in House settings and while creating a house, and let visitors follow the switch, in src/ui/components/LookPicker.tsx
  - **Blocked by**: T010, T011, T012 (merged **and** applied to production)
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-2.6, AC-6.2 (visitors' read)
  - **Files**:
    - src/ui/components/LookPicker.tsx (new), src/ui/components/Pickers.test.tsx, src/app/dev/ui/sections/PickersSection.tsx;
    - src/modules/identity/schemas.ts, schemas.test.ts, commands/createHouse.ts, commands/updateHouse.ts, queries/getCurrentMember.ts, index.ts;
    - src/lib/look.ts, src/lib/look.test.ts, src/lib/release-switches.ts, src/lib/db/transaction.ts (its comment on what visitors can read);
    - (shell)/settings/house/ (page.tsx, HouseSettingsForm.tsx, actions.ts), src/app/new-house/ (page.tsx, NewHouseForm.tsx, actions.ts);
    - messages/he.json, messages/en.json;
    - tests/integration/houses.test.ts, identity.test.ts, release.test.ts, tests/e2e/look/house-look.spec.ts (new), tests/e2e/house-settings.spec.ts, tests/e2e/create-house.spec.ts;
    - docs/product/ui-ux.md (Personalization), docs/product/houses-and-members.md, docs/architecture/architecture.md.
  - **As built**: also tests/e2e/gallery-checks.ts, src/lib/release.ts (a comment), docs/architecture/ui-components.md and contracts/look.md. In House settings, the "export the money" button now wraps, because it made the page scroll sideways at 320 px.
  - **Acceptance criteria**:
    - `lookSchema` holds the values of `identity.houses.look` in data-model.md; a unit test keeps it equal to src/ui/looks.ts.
    - "House colours" (צבעי הבית) with Ocean (אוקיינוס) and Night blue (כחול לילה), each drawn in its own colours. In today's design both screens keep the accent colour's picker, and saving there doesn't touch the look; saving a look doesn't touch the accent colour.
    - Choosing previews at once; leaving without saving puts the saved one back.
    - `getDesign()` uses the house's look; an unknown value is Ocean.
    - A visitor's page reads the switch once per request, in production only, in a visitor transaction. If the read fails, today's design shows and the page works.
  - **Tests**:
    - E2E "012 AC-2.1 House colours shows both looks, with the house's marked".
    - E2E "012 AC-2.2 choosing previews at once, and another member sees it on their next screen".
    - E2E "012 AC-2.3 creating a house offers the two looks, with Ocean chosen".
    - E2E "012 AC-2.6 a member's light or dark mode stays when the look changes".
    - Integration "012 AC-2.4 a house is on Ocean until an adult changes it", "012 AC-2.5 a kid's and an outsider's change is refused".
    - Integration and unit "012 AC-6.2 a visitor's page follows the look switch, and shows today's design if it can't be read".
  - **How to test manually** (preview link):
    1. In House settings, "House colours" shows both looks, with Ocean marked.
    2. Choose Night blue: the page changes at once. Leave without saving: Ocean is back.
    3. Save Night blue. In the other adult's browser, open any screen: Night blue, in their own light or dark mode.
    4. As a newcomer, create a house: the two looks, with Ocean chosen.
    5. Show today's design on the preview (`/dev/ui`): House settings has the accent colours again, with your old one marked.
    6. Sign out: Ocean.

- [x] T014 [US6] Check every screen, the switch and the speed, and release the look, in tests/e2e/look/every-screen.spec.ts and specs/012-new-look/release-notes.md
  - **Blocked by**: T001–T013. If the export (spec 011) has screens on `main`, they're restyled here.
  - **Covers**: AC-1.1, AC-1.3, AC-1.6, AC-6.1, AC-6.2, AC-6.3, AC-6.4, AC-6.6
  - **Manual-only exception (constitution IV)**: AC-6.6's speed needs the real network and the test address. Closest automated check: a signed-in screen makes as many database transactions as before, and a visitor's one more.
  - **Files**:
    - tests/e2e/look/every-screen.spec.ts, tests/e2e/production-look/switch.spec.ts (new), playwright.config.ts;
    - src/ui/fonts.ts (Google Sans is preloaded instead of Noto Sans);
    - any screen the walk finds;
    - specs/012-new-look/release-notes.md (new), docs/product/ui-ux.md, docs/architecture/architecture.md, docs/architecture/ui-components.md, README.md.
  - **As built**:
    - The walk found no screen to fix, the export's included, so no screen changed.
    - Each page's address, and the house they're opened in, are in tests/e2e/look/addresses.ts (new). T010's two tests that walked part of the screens (AC-1.1 and AC-4.1 in screens.spec.ts) are now this walk. Theirs measured sideways scrolling against `innerWidth`, which grows with the page on a phone, so it never failed; the walk measures against the 320 px it sets.
    - The two checks that need no browser are tests/boundaries/both-designs.test.ts and tests/integration/look-transactions.test.ts (new).
  - **Acceptance criteria**:
    - **Every screen:** the test takes its addresses from the `page.tsx` files, so a new page without an address fails it. On each it fails on Noto Sans, on a card with today's outline, on sideways scrolling, and on two solid buttons in a card or form.
    - **The switch:** a new Playwright project, `production-look`, depends on `production-mode`, because all production tests share the switches. It turns `look` on and off in one file, one test at a time, and always puts it back off. The phone projects ignore its folder too (their pattern `/production\//` doesn't match it).
    - The release notes say what's new, what to turn on, how to go back, what the owner checked, and what wasn't measured.
    - `npm run check:ac` reports every criterion covered except AC-6.7, which T015 covers.
  - **Tests**:
    - E2E "012 AC-1.1 every page is in the new look", "012 AC-1.3 …in Google Sans", in Ocean and in Night blue.
    - Production e2e "012 AC-6.1 with look off, today's design and the house's accent colour, signed in and signed out".
    - Production e2e "012 AC-6.2 turned on, the next screen is in the new look, visitors' too", "012 AC-1.6 …in Ocean".
    - Production e2e "012 AC-6.3 turned off again, today's design is back with the accent colour".
    - "012 AC-6.4 the tests of specs 001–011 run in both designs": a check that playwright.config.ts still splits the projects between the two.
    - Integration "012 AC-6.6 a signed-in screen makes no more database transactions than before".
  - **How to test manually**:
    1. On the preview link, run [quickstart.md](quickstart.md), scenarios 1–4, in both looks.
    2. Decide whether it still looks like a generic application (SC-001), and whether each main screen's fact is clear within 5 seconds (SC-002).
    3. Read the release notes.
    4. (No checkbox, after merging.) Run quickstart scenario 5 in production: turn on `look`, look around signed in and signed out, turn it off and on again, and time five screens. Then do the new phone checks in your next pre-production round.

---

## Phase 6: Clean-up, two weeks after the release

- [ ] T015 [US6] Remove today's design, its six accent colours and the switch from the code, in src/ui/ and src/lib/look.ts
  - **Blocked by**: T014, `look` on in production for two weeks, and the owner's agreement
  - **Covers**: AC-6.7 (code part)
  - **Files**:
    - src/ui/palettes.ts, src/ui/components/PalettePicker.tsx (deleted), src/ui/tokens.css, src/ui/fonts.ts, src/ui/theme.ts, src/app/globals.css (the `look:` prefix goes), every component and screen with `look:` classes;
    - src/lib/look.ts, src/lib/release-switches.ts, src/lib/gallery-preview.ts, src/app/dev/ui/, src/app/brand-icons.test.ts (it reads the icon's teal from the palettes), src/modules/identity/;
    - playwright.config.ts (one design), tests that name a palette or a design;
    - messages/he.json, messages/en.json, docs/product/ui-ux.md, docs/architecture/.
  - **Acceptance criteria**:
    - Each `x look:y` becomes `y`. No screen looks different from the day before.
    - The code reads neither `identity.houses.accent_palette`, the five-argument `create_house`, nor the switch. The database still has them.
    - The app icon stays teal.
  - **Tests**:
    - Unit "012 AC-6.7 no old palette, look: prefix or switch is left in the code".
    - The whole suite passes, in one design.
  - **How to test manually** (preview link):
    1. Compare Today, Money, Tasks, a form and sign-in with production: no difference.
    2. House settings still offers the two looks. Change yours and change it back.

- [ ] T016 [US6] Drop what's left of the old design from the database, in supabase/migrations/00NN_remove_accent_palette.sql
  - **Blocked by**: T015 (merged **and** deployed to production), and every open pull request that has a migration
  - **Covers**: AC-6.7 (database part)
  - **Files**:
    - supabase/migrations/00NN_remove_accent_palette.sql, src/lib/db/types.ts, supabase/tests/ (house_look, founding, identity, member_rules), tests/integration/ where they name it;
    - docs/architecture/data-model.md.
  - **Acceptance criteria**:
    - Dropped: `identity.houses.accent_palette`, the five-argument `create_house`, the `look` row and the visitors' read rule with its grant.
    - A separate pull request from T015, because the code running during a deploy would otherwise ask for a missing column (research R4).
    - The pull request says that this can't be undone: each house's old accent colour is gone for good.
  - **Tests**:
    - pgTAP "012 AC-6.7 the accent colour, the old create_house and the look switch are gone, and visitors can read no switch".
    - The whole suite passes.
  - **How to test manually**:
    1. `npm run db:reset && npm run test:db`: passes.
    2. On the preview link, create a house, change its look, and sign out: everything works.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 the two looks (US1) | — |
| T002 basic pieces (US4) | T001 |
| T003 the frame (US5) | T002 |
| T004 the summary card (US3) | T001 |
| T005 Today (US3) | T002, T003, T004 |
| T006 Money (US3) | T002, T003, T004 |
| T007 Tasks and calendar (US3) | T002, T003, T004 |
| T008 Shopping (US3) | T002, T003, T004 |
| T009 Events, Documents, Notifications (US3) | T002, T003, T004 |
| T010 the other signed-in screens (US4) | T002, T003 |
| T011 visitors' screens (US1) | T002 |
| T012 the database change (US2) | No other open pull request with a migration |
| T013 choosing the look (US2) | T010, T011, T012 |
| T014 last checks and release (US6) | T001–T013 |
| T015 remove the old design (US6) | T014, two weeks, the owner's agreement |
| T016 drop its database parts (US6) | T015, no other open pull request with a migration |

## Parallel opportunities

No task is marked [P]: each one edits `messages/*.json`, the gallery or `src/ui/index.ts`, so two at once would need merging by hand. If you do want two sessions on this spec:

- **After T001:** T002 and T004.
- **After T004:** T005–T011, in any order.
- **Any time without an open migration:** T012.

## Implementation strategy

- **First look (T001–T004):** approve the colours and the pieces in the gallery before any screen is built on them.
- **Smallest useful step (US3):** T005 and T006. Today and Money are enough to judge the direction on a preview.
- **Then** the other screens (T007–T011), choosing the look (T012, T013) and the release (T014).
- Nothing is visible in production until you turn on `look`, so every merge is safe.
- **Batches:** a natural split is T001–T004, T005–T009, T010–T011, then T012, T013 and T014 one at a time. T015 and T016 come later, each alone.
