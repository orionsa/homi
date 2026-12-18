---
description: "Tasks for spec 006 — App shell, navigation and desktop layout"
---

# Tasks: App shell, navigation and desktop layout

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/navigation.md](contracts/navigation.md), [contracts/ui-components.md](contracts/ui-components.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).

- **Test names:** every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first, for example `"006 AC-1.2 the drawer lists today, money, the house's items and sign-out in order"` (decision #54).
- **What `npm run check:ac` requires:** a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- **Manual-only exceptions:** two criteria, declared in T001 with their reasons: AC-3.3 (speed over the real network) and AC-3.4 (the targets written down and recorded in release notes).

**Organization**:

- **One task, one pull request,** on branch `006-app-shell/<task-id>`. The exception is T007, which is commits in the money pull request (#82).
- **Order:** phases follow the plan's build order (speed first, then the new pieces, then the frame), and within that the user stories in priority order.
- **Desktop tests:** layout and navigation tests live in `tests/e2e/shell/`, which the phone **and** desktop projects run (research R11). Feature tests stay on the phone projects.

**"(… part)" in Covers**: the task builds and tests that part of the criterion, and a later task finishes it. The test it adds already carries the criterion's id.

**No release switch** (research R13): each task leaves every screen complete, so merging changes production's layout at once. Each pull request says what production will look like after the merge.

**How to read a task**:

- The checklist line says what and where.
- The indented block says:
  - what must be merged first (**Blocked by**);
  - which acceptance criteria it covers;
  - the files;
  - its own acceptance criteria;
  - its tests;
  - the steps you run before ticking the pull request's checklist.

---

## Phase 1: Speed first

**Purpose**: find out how much of the slowness is distance, and fix that before anything else (research R1, R12).

- [x] T001 [US3] Pin the server region and measure in vercel.json and scripts/measure-speed.ts
  - **Built** in PR #87 (commit 01b1f69); ticked on 2026-12-18, when the spec was closed.
  - **Blocked by**: none
  - **Covers**: AC-3.3 (manual-only, region part), AC-3.4 (manual-only, targets part)
  - **Files**:
    - vercel.json (new: `"regions": ["dub1"]`);
    - scripts/measure-speed.ts and scripts/measure-speed.test.ts;
    - .env.example (three names, no values: `MEASURE_BASE_URL`, `MEASURE_USER_PASSWORD`, `VERCEL_AUTOMATION_BYPASS_SECRET`);
    - package.json (`npm run measure:speed`);
    - docs/product/ui-ux.md ("Speed targets": the targets of AC-3.3 and how they're measured, replacing "default assumed"; change-log line);
    - docs/architecture/decisions.md (region in the repository; measuring by script, not in CI);
    - docs/architecture/architecture.md (change log; the region under hosting);
    - README.md (how to run the measurement).
  - **Acceptance criteria**:
    - **Region:** `vercel.json` sets the function region to Dublin. After merge, Vercel's deployment summary shows `dub1` for the app's functions.
    - **What the script does:** `npm run measure:speed` signs in as Admin A on `MEASURE_BASE_URL` with `MEASURE_USER_PASSWORD` (the test address's password; it falls back to `TEST_USER_PASSWORD`, which locally is a different, generated one), sending `VERCEL_AUTOMATION_BYPASS_SECRET` as the `x-vercel-protection-bypass` header when it's set. It then:
      - opens Today, Members, Profile and House settings (and, once money is on the frame, Money) 10 times each;
      - saves the profile's name 10 times, then puts it back;
      - prints, per step, the 9-of-10 time and the slowest, in a table ready to paste into a pull request.
    - **What it refuses:**
      - production: `HOMI_ENV=production`, or an address whose sign-in page has no test form (production never shows it; `.env.local` holds no production address to compare with);
      - running without a password;
      - an address that isn't `https://` (except localhost).
    - **What it never prints:** the password, the bypass value or cookies.
    - **The numbers:** the pull request shows the table for the test address after the region change. The owner moved the region in Vercel's settings before this task started, so there are no "before" numbers (product owner, 2026-12-11).
    - **ui-ux.md** has the speed targets and how they're measured.
  - **Manual-only exception (constitution IV)**: AC-3.3 and AC-3.4 can't be automated.
    - **AC-3.3:** it is about the deployed app over a real network, which CI can't reproduce, and the test address is behind Vercel's sign-in (research R12).
    - **AC-3.4:** it is about what the product docs and release notes say.
    - **Closest automated check:** the unit tests of the script's percentile and refusal logic.
    - Both are listed in the coverage script's exceptions.
  - **Tests**: unit tests for:
    - the 9-of-10 and slowest calculation, on a fixed list of times;
    - the refusal of production addresses and of a missing password;
    - that the printed table contains no setting's value.
  - **How to test manually**:
    1. Merge. Check in Vercel → the deployment → Functions that the region is Dublin (`dub1`).
    2. Read the before-and-after table in the pull request. Open the test address on your phone: Today and Members open noticeably faster than on 2026-12-11.

---

## Phase 2: The new pieces (blocks the frame)

**Purpose**: every UI piece the frame and the wide screens need, in `@/ui` and the gallery, before any screen uses them (plan, research R3, R7–R10).

- [x] T002 Build the navigation, width, section-bar and name pieces in src/ui/ with gallery sections and desktop test projects
  - **Blocked by**: none (can be built while T001 waits for review)
  - **Covers**: AC-1.4 (part), AC-1.5 (part), AC-1.6 (part), AC-1.7 (part), AC-3.2 (part), AC-4.2, AC-5.2 (part)
  - **Files**:
    - **New components** in src/ui/components/: NavDrawer.tsx, NavList.tsx, SideNav.tsx, TopBar.tsx (with `NavMenuProvider`), QuickAddButton.tsx, SectionTabs.tsx, PageBody.tsx (PageBody, Columns, FormWidth), CenteredCard.tsx, HomiLogo.tsx (the logo, used by the navigation and the card).
    - **Changed components:** src/ui/components/Avatar.tsx (full name on hover and long press), MemberRow.tsx (label), Toast.tsx (own action button, pending state).
    - **Helpers and store:**
      - src/ui/member-labels.ts with member-labels.test.ts;
      - src/ui/nav-drawer-swipe.ts with its test (the swipe arithmetic, pure);
      - src/ui/toast-store.ts (`updateToast`, pending), with toast-store.test.ts.
    - **Other source files:** src/ui/primitives/sheet.tsx (`side: "start"`), src/ui/index.ts, src/ui/icons.tsx (menu, close, the navigation icons, and `navIcons`: icons by name, because the server can't hand icon components to the browser), src/app/globals.css (the drawer's slide).
    - **Gallery and messages:**
      - src/app/dev/ui/sections/ShellSection.tsx (drawer, sidebar, top bar, "+" with 0, 1 and 3 kinds and the floating one, section bar, columns and widths, centred card), PhotoPickerSection.tsx (member labels under MemberRow) and ToastSection.tsx (a slow undo);
      - messages/he.json and messages/en.json (navigation and top-bar texts, "Undoing…", "Undone", "Add").
    - **Tests and config:**
      - tests/e2e/gallery.spec.ts;
      - tests/e2e/shell/components.spec.ts;
      - playwright.config.ts (`desktop-he`, `desktop-en`: Desktop Chrome 1440 × 900, running `tests/e2e/shell/` only; the phone projects also run `tests/e2e/shell/`).
    - **Docs:**
      - docs/architecture/ui-components.md (the new pieces, with change-log line);
      - docs/architecture/decisions.md (#65 drawer on the Radix dialog, no new package; #66 desktop test projects);
      - docs/architecture/architecture.md (the testing table);
      - README.md (end-to-end tests now also run at desktop size).
  - **Acceptance criteria** (each as in [contracts/ui-components.md](contracts/ui-components.md)):
    - **`NavDrawer`:**
      - opens from the start edge, at most 85% and 320 px wide, over a dimmed screen;
      - closes with Escape, a tap outside, the close button, a swipe of more than a third of its width towards its edge (less springs back), and the browser's back;
      - while open, focus stays inside and starts on the current item; it returns to the button that opened it;
      - under reduced motion it appears without sliding.
    - **`SideNav`:** shows only from 1024 px. It's a `nav` landmark named "Main navigation", with every item reachable with Tab in order and a focus ring, and the current one `aria-current="page"`.
    - **`QuickAddButton`:**
      - 0 kinds: renders nothing;
      - 1 kind: a link, named from the kind's `addLabel` ("Add expense"), showing its `label` ("Expense") in the sidebar;
      - several kinds: a menu listing them;
      - under 1024 px it's fixed at the bottom end corner and hidden while a text field has focus.
    - **`PageBody`:** leaves room under its content for the floating button.
    - **`SectionTabs`:** never wraps, scrolls the current item into view under 1024 px, and shows every item from 1024 px.
    - **Width pieces:**
      - `Columns` stacks under 1024 px and is 2:1 side by side from 1024 px;
      - `FormWidth` is at most 640 px;
      - `PageBody` is at most 1200 px;
      - `CenteredCard` is at most 480 px with the logo.
    - **`memberLabels`:**
      - first words;
      - full names for members whose first word clashes, compared without letter case;
      - one-word names;
      - Hebrew and English names.

      See `data-model.md` MemberLabel.
    - **`Avatar`:** its `title` is the full name, and a 500 ms press shows the full name until release.
    - **Undo toast:**
      - pressing the action keeps the toast open showing its pending label, with no timer, until the caller updates it;
      - the update shows the outcome, which then closes after the usual time.
  - **Tests**:
    - **Unit:**
      - `memberLabels` table: same first word, same full name, case, one word, extra spaces;
      - the swipe arithmetic (closes past a third, springs back under it, direction in Hebrew and English);
      - `updateToast` and the pending action.
    - **End-to-end in tests/e2e/shell/components.spec.ts**, on the gallery, in phone and desktop projects:
      - "006 AC-1.4 the drawer closes with escape, outside tap, close button, swipe and back";
      - "006 AC-1.5 focus stays in the drawer and returns to the menu button";
      - "006 AC-1.6 the quick-add button with no, one and several kinds";
      - "006 AC-1.7 the floating button leaves the last row and the save button visible";
      - "006 AC-3.2 an undo toast stays open while undoing and shows the outcome";
      - "006 AC-4.2 an avatar shows the full name on hover and long press";
      - "006 AC-5.2 the section bar never wraps and scrolls the current section into view".
    - **Gallery:** the gallery's existing checks (axe, 44 × 44 targets, Tab order, contrast in both themes and every palette) cover every new piece.
  - **How to test manually** (on the preview link, `/dev/ui`):
    1. **Drawer section:** open the drawer and close it each of the five ways. On your phone, also with a swipe and the back gesture.
    2. **"+" section:** with one kind it's a single round button; with three, it opens a short menu.
    3. **Section bar:** narrow the window: it scrolls sideways and never makes a second line.
    4. **Undo toast:** press "Undo": "Undoing…" stays until "Undone".
    5. **Avatars:** hover an avatar on the computer, and long-press it on the phone: the full name shows.

---

## Phase 3: User Story 1 — Moving around the app on a phone (P1) 🎯 MVP

**Goal**: every members' screen has the frame: on phones the menu button, drawer and "+", and on computers the sidebar. Home's buttons move into the navigation.

**Independent Test**: on a phone, move between Today, Members, Profile and House settings with the drawer, and check setup and the signed-out screens have no frame (quickstart, Scenario 1). On a computer, the same with the sidebar.

- [x] T003 [US1] Draw the frame around every members' screen in src/app/(app)/(shell)/
  - **Blocked by**: T002
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-1.8, AC-1.9, AC-2.1, AC-2.6, AC-2.7 (part)
  - **Files**:
    - **First commit, file moves only:** src/app/(app)/{page.tsx, loading.tsx, members/, profile/, settings/} → src/app/(app)/(shell)/…. Imports are fixed; nothing else changes.
    - **The frame:**
      - src/app/(app)/(shell)/layout.tsx (the frame: house, switches, kinds);
      - src/app/(app)/(shell)/navigation.ts with navigation.test.ts (the lists in [contracts/navigation.md](contracts/navigation.md), filtering and current item; `data-model.md` NavItem.feature, NavItem.matches, QuickAddKind.feature);
      - src/app/(app)/(shell)/ShellClient.tsx (drawer state; closes when the width crosses 1024 px).
    - **Screens:**
      - src/app/(app)/(shell)/page.tsx (home: the button row removed, title "היום" / "Today");
      - each moved page's header becomes `TopBar` (menu on part screens, Back inside a part);
      - sign-out moves into the navigation: src/app/SignOutButton.tsx is reused.
    - **Visitors' screens and setup** use `CenteredCard`: src/app/(public)/…, src/app/(auth)/sign-in/…, src/app/join/…, src/app/new-house/…, src/app/no-house/…, src/app/(app)/setup/…. Privacy and terms use `width="reading"` (at most 672 px), added to `CenteredCard` for their long text.
    - **Messages:** messages/he.json and messages/en.json.
    - **Tests:**
      - tests/e2e/shell/navigation.spec.ts and tests/e2e/shell/quick-add.spec.ts;
      - existing e2e tests that clicked home's buttons now use the navigation (tests/e2e/helpers.ts gets `isWide(page)`, `openNavigation(page)`, `goTo(page, item)` and `signOutFromNavigation(page)`, working at both widths); tests that looked for the house's name on home look inside `page-body`, because the navigation shows it too;
      - tests/e2e/production/shell.spec.ts (production-mode project).
    - **Docs:** docs/architecture/architecture.md (the frame, the route group, change log); docs/architecture/ui-components.md (`CenteredCard`'s `width`).
    - **Messages removed:** `home.profile`, `home.members`, `home.houseSettings` (home's buttons are gone).
    - src/app/(app)/setup/loading.tsx: guided setup keeps its own loader, because `loading.tsx` moved into `(shell)` with the screens.
  - **Acceptance criteria**:
    - **Phones (narrow):**
      - every screen under `(shell)` has the top bar: on a part's main screen the menu button and the title; inside a part, Back and the title;
      - the drawer lists exactly the items of [contracts/navigation.md](contracts/navigation.md) whose switch allows them, in that order, with the house above and sign-out last;
      - the current item is marked, and choosing an item closes the drawer and opens it.
    - **Switches:**
      - with `houses` off, House settings and Members aren't listed;
      - there's no Money until T007;
      - with no quick-add kinds, there's no "+".
    - **Computers (from 1024 px):** the sidebar replaces the menu button with the same list, and stays visible on every framed screen.
    - **Setup and visitors' screens:** guided setup, sign-in, the homepage, privacy, terms, joining, `/new-house` and `/no-house` have no menu, sidebar or "+". From 1024 px they're a centred card with the logo.
    - **Width changes:** crossing 1024 px closes an open drawer and keeps what was typed in a form.
    - **No address changes.**
  - **Tests**:
    - **Unit (`navigation.test.ts`):** the order, switch filtering, the current item (longest match; `/` only on `/`), and the kinds rule.
    - **End-to-end** (phone and desktop projects):
      - "006 AC-1.1 every framed screen has the top bar with menu or back";
      - "006 AC-1.2 the drawer lists the parts, the house's items and sign-out in order";
      - "006 AC-1.3 items follow the release switches";
      - "006 AC-1.4 choosing an item closes the drawer and opens the screen";
      - "006 AC-1.5 the drawer keeps focus inside";
      - "006 AC-1.8 screens inside a part show back" (on computers it also checks the sidebar marks the part; phones show Back instead of the menu there, so no drawer);
      - "006 AC-1.9 setup and visitors' screens have no navigation";
      - "006 AC-2.1 the sidebar is always visible from 1024 px with the same items";
      - "006 AC-2.6 visitors' screens and setup are a centred card on computers";
      - "006 AC-2.7 crossing 1024 px switches drawer and sidebar and keeps typed text".
    - The production-mode project checks there's no Money item in production.
    - The whole existing e2e suite passes with the new helpers.
  - **How to test manually** (preview link): quickstart Scenario 1, steps 1–8, and Scenario 3, steps 1, 6 and 7.

**Checkpoint**: the frame is on every members' screen. Production shows it after merge.

---

## Phase 4: User Story 2 — Using Homi on a computer (P1)

**Goal**: the screens on `main` use the width: home's cards in two columns, members as rows, forms at a readable width.

**Independent Test**: at 1440, 1280 and 1024 px, every framed screen uses the width without overlapping, and at 320 px nothing breaks (quickstart, Scenario 3).

- [x] T004 [US2] Lay out home, members, profile, house settings and setup for wide screens in src/app/(app)/(shell)/ and src/app/(app)/setup/
  - **Blocked by**: T003
  - **Covers**: AC-2.2, AC-2.3 (Today part), AC-2.4 (members part), AC-2.5 (part), AC-2.7 (part), AC-4.1 (members part)
  - **Files**:
    - src/app/(app)/(shell)/page.tsx (`PageBody`, `Columns`: the house card and checklist in two columns);
    - src/app/(app)/(shell)/members/page.tsx (rows with `memberLabels`, see `data-model.md` MemberLabel);
    - src/app/(app)/(shell)/members/[id]/page.tsx, members/kids/new/page.tsx, profile/page.tsx and settings/house/page.tsx (`FormWidth`);
    - src/app/(app)/setup/…: no change. `CenteredCard` is at most 480 px, narrower than `FormWidth`'s 640, so setup's forms are already within it (the test checks the card's width);
    - every remaining `max-w-md` in src/app replaced by the pieces (T003 had already removed the last ones);
    - existing e2e tests that found a member's row by its full name now find it by the avatar's full name (its `title`), because the row shows the first name: tests/e2e/members.spec.ts, profile.spec.ts, house-settings.spec.ts;
    - tests/e2e/shell/layouts.spec.ts;
    - docs/architecture/ui-components.md (which screen uses which piece).
  - **Acceptance criteria**:
    - **Content width:** on every framed screen it's at most 1200 px beside the sidebar.
    - **Home:** from 1024 px, home's cards sit in two columns.
    - **Members:** one row per member with avatar, label (first name, or full name on a clash) and role on one line.
    - **Forms:** the profile, house-settings, kid and setup forms are at most 640 px.
    - **Every screen** has no sideways scrolling and nothing overlapping or cut:
      - at 1024, 1280 and 1440 px;
      - at 320 and 390 px (phones);
      - in Hebrew and English.
  - **Tests**: end-to-end in tests/e2e/shell/layouts.spec.ts, which visits every framed screen and setup at the five widths (phone projects at 320 and 390 px, desktop projects at 1024, 1280 and 1440 px, in each language):
    - "006 AC-2.2 content is at most 1200 px beside the sidebar";
    - "006 AC-2.3 today's cards sit in two columns on computers";
    - "006 AC-2.4 members are rows with name and role on one line";
    - "006 AC-2.5 forms are at most 640 px";
    - "006 AC-2.7 no screen overflows or overlaps from 320 to 1440 px";
    - "006 AC-4.1 members show first names, or full names when they clash".

    Each test makes its own house of two (`houseOfTwo`); the last adds a kid who shares the admin's first name, and one who shares nobody's.
  - **How to test manually** (preview link):
    1. Quickstart Scenario 3, steps 2–5.
    2. Scenario 5, steps 1, 3 and 4 (rename Adult A to "Admin B", check both full names show, rename back).

---

## Phase 5: User Story 3 — Knowing it's working, and that it's fast (P1)

**Goal**: every tap shows something at once, and the app meets the speed targets.

**Independent Test**: on a slowed network, every navigation item and save button shows its state at once. The measurement script shows the targets met (quickstart, Scenario 4).

- [x] T005 [US3] Mark taps at once and check every form's pending state in src/ui/components/NavList.tsx and tests/e2e/shell/feedback.spec.ts
  - **Blocked by**: T003
  - **Covers**: AC-3.1, AC-3.2 (part)
  - **Files**:
    - src/ui/components/NavList.tsx (`useLinkStatus`: the tapped item is marked at once);
    - src/app/(app)/(shell)/loading.tsx (the loader, checked);
    - any form whose submit button doesn't use `Button`'s `loading` (found by the test below). There were two, both now reading their form's status (`useFormStatus`): profile's language and theme chips (src/app/(app)/(shell)/profile/ChoiceButton.tsx: the pressed chip shows the spinner, the row is disabled) and setup's "done" on the members step (src/app/(app)/setup/members/FinishButton.tsx);
    - src/ui/index.ts exports `Spinner` (for the chips); src/ui/components/Toast.tsx marks its spinner `data-testid="toast-pending"` for the test;
    - tests/e2e/shell/feedback.spec.ts;
    - tests/e2e/fixtures.ts (a `slowNetwork(page, ms)` helper delaying every request through Playwright's routing; it returns a function that stops the delay).
    - src/app/(app)/(shell)/loading.tsx: checked, unchanged (the loader inside the frame).
  - **Acceptance criteria**:
    - With every server response delayed by 2 s, within 100 ms of a tap:
      - a navigation item is marked current and the loader shows;
      - every submit button on every framed screen and setup shows its spinner and ignores a second press.
    - The gallery's undo toast keeps "Undoing…" for the whole delay (money's real undo is finished in T007).
  - **Tests**: end-to-end (phone and desktop projects):
    - "006 AC-3.1 a tapped navigation item is marked within 100 ms on a slow network";
    - "006 AC-3.1 every form's submit shows its spinner at once and can't be pressed twice", which visits each form: profile, a theme chip, house settings, making and cancelling an invite, adding and changing a kid, a role, removing a member, setup's you, kid and done, leaving (as the other member) and deleting the house. The page itself times the tap and the spinner, and the test counts the server actions sent: one per press;
    - "006 AC-3.2 undo stays and says undoing on a slow network".
  - **How to test manually** (preview link):
    1. Quickstart Scenario 4, steps 1–2: in your browser's developer tools, choose a slow network ("Slow 4G"), then tap navigation items and save buttons.

- [x] T006 [US3] Make fewer trips to the database (steps 1 and 2 of research R2), in src/lib/release-switches.ts, src/lib/release.ts and src/lib/auth.ts
  - **Blocked by**: T003. Built without T001's after-region numbers: the product owner asked for steps 1 and 2 anyway, as a clean start before spec 009 (2026-12-18). Step 3 (`getClaims`) is not done: it would let a signed-out device keep opening pages until its token runs out.
  - **Covers**: AC-3.3 (manual-only, code part)
  - **Files**:
    - src/lib/release-switches.ts (new): `FEATURES`, `readReleaseSwitch` (still used by the jobs) and `readReleaseSwitches`, every switch in one query. Kept apart from release.ts so auth.ts can use it without the two files importing each other;
    - src/lib/auth.ts: one cached read per request gives both `getMembership` and `getReleaseSwitches`, in one transaction;
    - src/lib/release.ts: `isReleased` answers from `getReleaseSwitches`; it re-exports what release-switches.ts has, so other imports didn't change;
    - src/lib/auth.test.ts (new), src/lib/release.test.ts, tests/integration/release.test.ts;
    - docs/architecture/architecture.md (change log).
  - **Acceptance criteria**:
    - every page reads the person's membership and all the release switches in one transaction, once per request, instead of one transaction for the membership and one per switch;
    - behaviour is unchanged: the whole test suite passes; signed out, every switch still counts as off; a flipped switch still takes effect on the next request.
  - **Tests**:
    - integration: `readReleaseSwitches` returns every switch, as a signed-in person, and sees a flip at once;
    - unit: `isReleased` answers from the request's switches; membership and switches come from one transaction, once per request; signed out, no transaction and every switch off.
  - **How to test manually**:
    1. On the preview link, click through Today, Money, Shopping, Tasks and Members: everything appears as before.
    2. T001's speed table is still to come; it will show the numbers with this change in.

---

**Checkpoint**: the frame on `main` is complete and fast. Money comes next, in its own pull request.

---

## Phase 6: User Stories 4 and 5 for money — money on the frame (P2)

**Goal**: money's screens get the frame, the wide layouts, the section bar, first names and undo with progress. The owner then tests money once, in its final layout.

**Independent Test**: money's manual checklist, round 2, on a phone and on a computer (spec SC-003). Quickstart Scenarios 2, 3 (step 4), 4 (step 3), 5 (step 2) and 6.

- [x] T007 [US5] Move money onto the frame in PR #82: src/app/(app)/(shell)/money/
  - **Blocked by**: T003, T004, T005 (and T006 if it has code). Done as commits in PR #82 after it's updated from `main`.
  - **Covers**: AC-1.6, AC-1.7, AC-2.3, AC-2.4, AC-2.5, AC-2.7, AC-3.2, AC-4.1, AC-5.1, AC-5.2
  - **Files** (in PR #82's branch):
    - **Moves:** src/app/(app)/money/ → src/app/(app)/(shell)/money/ (its own commit, moves only).
    - **Navigation:** src/app/(app)/(shell)/navigation.ts (Money item and the expense quick-add kind, both on `finance`; see `data-model.md` NavItem and QuickAddKind).
    - **Screens:** every money page gets `TopBar`, `PageBody`, `SectionTabs`, `Columns` (month, tag), rows (bills, income, tags, categories, stores, deleted) and `FormWidth` (expense, bill, income, refund and category forms). As built: one `MoneyScreen` in the money folder draws the top bar, section bar and content for every money page. The Money basics setup step is in `CenteredCard`, like the other setup steps (narrower than `FormWidth`).
    - **Rows and undo:**
      - src/ui/components/MoneyRow.tsx (the payer's label from `memberLabels`);
      - src/app/(app)/(shell)/money/UndoDelete.tsx (the pending toast; as built, `useUndoToast` there is shared by deleting an expense and a bill too, and a failed undo says so). The screen is refreshed by the frame (src/app/(app)/(shell)/screen-refresh.ts, registered by ShellClient), so "restored" is shown only once the record is back on the screen.
      - As built: src/app/(app)/(shell)/money/member-label.ts (first names for money's lists).
    - **Home:** home's money cards in the Today columns.
    - **Tests:**
      - tests/e2e/shell/layouts.spec.ts (+ every money screen);
      - tests/e2e/shell/quick-add.spec.ts (+ the expense kind);
      - tests/e2e/shell/money-sections.spec.ts;
      - tests/e2e/shell/feedback.spec.ts (+ undoing a deleted expense), tests/e2e/shell/money-screens.ts (every money screen of a seeded house);
      - money's existing e2e tests use the navigation helpers.
    - **Docs:** specs/006-app-shell/tasks.md (ticked in #82).
  - **Acceptance criteria**:
    - **Navigation:** money's item and "+" follow `finance`. "+" opens quick add from every framed screen except quick add itself, and never covers a last row or save button.
    - **Wide layouts:** from 1024 px:
      - the month's totals, must or nice, by category and bills waiting sit beside the list;
      - a tag's totals sit beside its expenses;
      - management lists are rows;
      - forms are at most 640 px.
    - **Section bar:** every money screen has it, with the current section marked.
    - **First names:** the month's list and an expense show the payer's first name next to the avatar. As built: the month's list and income show it; an expense's own page names the payer in its "Paid by" field, with no avatar.
    - **Undo:** "ביטול" after deleting an expense stays with "מבטל…" until the expense is back on the screen, with no refresh.
    - **Sizes:** no money screen overflows or overlaps from 320 to 1440 px.
  - **Tests**: end-to-end:
    - "006 AC-1.6 plus opens quick add for an expense from every framed screen";
    - "006 AC-1.7 plus never covers the last row or the save button";
    - "006 AC-2.3 money's summary sits beside the list on computers";
    - "006 AC-2.4 money's management lists are rows";
    - "006 AC-2.5 money's forms are at most 640 px";
    - "006 AC-2.7 no money screen overflows from 320 to 1440 px";
    - "006 AC-3.2 undoing a deleted expense shows progress and brings it back";
    - "006 AC-4.1 money rows show the payer's first name";
    - "006 AC-5.1 every money screen has the section bar with the current section";
    - "006 AC-5.2 money's section bar fits on computers and scrolls on phones".

    Spec 003's money tests all still pass.
  - **How to test manually**: money's checklist, round 2, on a phone and on a computer, plus quickstart Scenarios 2, 3 (step 4), 4 (step 3), 5 (step 2) and 6.

---

## Phase 7: Release

- [x] T008 Write the release notes in specs/006-app-shell/release-notes.md
  - **Closed without measuring** (product owner, 2026-12-18): the owner checks speed by using the app rather than by recording numbers, so the notes record that decision and Claude's checks; the script's table and the hand timing were not taken.
  - **Blocked by**: T007 merged (with #82), or T006 if the owner wants the frame's notes before money
  - **Covers**: none. This task checks AC-3.3 and AC-3.4 on production (manual-only, declared in T001), and SC-001–SC-005.
  - **Files**: specs/006-app-shell/release-notes.md, specs/006-app-shell/tasks.md
  - **Acceptance criteria**:
    - **Claude's checks:**
      - `npm run check:ac` reports every criterion covered or excepted;
      - CI is green on `main`;
      - the script's table for the test address is recorded.
    - **The owner's checks:**
      - quickstart Scenarios 1–6 on a phone and a computer, in Hebrew and English;
      - production timed by hand as in Scenario 4, step 5, and recorded in the notes.
  - **Tests**: none new; `check:ac` must pass with every criterion required.
  - **How to test manually**: the release notes' owner section.

---

## Dependencies & Execution Order

| Task | Blocked by |
| --- | --- |
| T001 region and measuring | none |
| T002 new pieces | none |
| T003 the frame | T002 |
| T004 wide screens | T003 |
| T005 feedback | T003 |
| T006 fewer trips (if needed) | T001, T003 |
| T007 money on the frame (in #82) | T003, T004, T005 (T006 if it has code) |
| T008 release notes | T007 |

**Notes on the order:**

- **Phase 2 before screens:** it must be merged before any screen uses the new pieces.
- **The MVP:** T003 (the frame on every screen) is the smallest step that fixes the worst of the test: no navigation, a phone column on computers. It's useful on its own.
- **Money:** money's pull request (#82) is updated from `main` only after T003–T005 are merged, so it moves once.
- **One at a time:** the repository's routine is one task at a time, unless the owner asks for a batch, as with money.

## Parallel opportunities

- **T001 and T002** touch different files (config and a script against `src/ui`), so T002 can be built while T001 waits for review.
- **T004 and T005** touch different files after T003 (page layouts against the navigation list and feedback tests).
- **T006** is independent of T004 and T005 (`src/lib` against screens).

```text
After T003 merges:
  T004  layouts of home, members, profile, settings, setup
  T005  feedback (NavList, feedback tests)
  T006  database trips (src/lib), only if T001's numbers need it
```

## Implementation Strategy

1. **Speed first (T001):** the cheapest, biggest win. Its numbers decide whether T006 has any code.
2. **Pieces, then the frame (T002, T003):** after T003, every screen has navigation on phones and computers.
3. **Then wide screens and feedback (T004, T005),** each one reviewable pull request.
4. **Money moves once (T007),** inside #82. Then the owner tests money in its final layout on both kinds of device.
5. **Release notes (T008)** record the speed in production.
