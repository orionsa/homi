# Feature Specification: App shell, navigation and desktop layout

**Feature Branch**: `006-app-shell/spec`

**Created**: 2026-12-11

**Status**: Draft, for the product owner's approval. The product owner answered its two questions and chose the navigation on 2026-12-11.

**Input**: The product owner's first manual test of the money feature (pull request #82, 2026-12-11) stopped after 9 checks:

- The screens were too hard to use to test.
- "Mobile first" never meant phone only: Homi needs a real phone view **and** a real desktop view.
- Every request took a few seconds, some more than 6.
- Two members with the same initials couldn't be told apart.
- "Undo" seemed to do nothing.

**Sources**:

- [ui-ux.md](../../docs/product/ui-ux.md): navigation (a default never built), speed targets, language and layout.
- [constitution](../../.specify/memory/constitution.md), principle VI: phone first, then scaled up.
- [ui-components.md](../../docs/architecture/ui-components.md): avatars and initials.
- Spec 003 (money), whose screens this spec also lays out.

## Overview

Today every members' screen is one phone-width column. On a computer it sits in the middle of the page.

There is no navigation between parts of the app:

- Home is a row of buttons.
- Money's sections (bills, income, tags, settings) are plain links that wrap onto two lines.

This spec gives Homi a frame shared by every members' screen:

- **On phones:** a menu button that opens the navigation as a side drawer, and a "+" button for quick add that's always visible.
- **On wide screens:** the same navigation as an always-visible sidebar, with "+" in it, and screens laid out to use the width.

It also fixes four things the first test showed, which belong to the whole app rather than to money:

- telling members apart;
- showing that an action is working;
- section links;
- speed.

**Actors**

- **Member**: signed in, with a house, on a phone or a computer.
- **Visitor**: signed out, or signed in without a house (homepage, sign-in, joining, creating a house).

**Widths** (used throughout):

- **Narrow**: under 1024 px wide. Phones, and tablets held upright: the drawer.
- **Wide**: 1024 px and over. Laptops and desktops, and tablets held sideways: the sidebar.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Moving around the app on a phone (Priority: P1)

A member on a phone opens the app's navigation from a menu button at the top of every members' screen. It slides in from the side as a drawer, listing every part of the app that's available to them. A "+" button for quick add is always visible, so they can add an expense from any screen.

**Why this priority**: Without navigation, every test or real use starts by going back to home. That was the first thing that made testing impossible.

**Independent Test**: Sign in on a phone-size screen, move between Today, Money and the house's settings with the drawer, and add an expense with "+" from each one.

**Acceptance criteria**

- **AC-1.1** At narrow widths, every members' screen has a top bar with:
  - a menu button at the start edge (labelled "Menu" for screen readers, at least 44 × 44);
  - the screen's title.

  The menu button opens the drawer.
- **AC-1.2** The drawer slides in from the start edge (the right in Hebrew, the left in English) over the screen, and dims the rest. It lists, in this order:
  - the Homi logo and the house's name;
  - the parts of the app: **Today** (היום), **Tasks** (משימות), **Money** (כסף), **Shopping** (קניות);
  - the house's items: **House settings**, **Members**, **Profile**;
  - **Sign out**.

  Each item has an icon and a label and is at least 44 × 44. The current part is marked visually and for screen readers. Events and Documents join the list when their specs add them.
- **AC-1.3** A part of the app is listed only when it exists and its release switch allows it (spec 001: on in production, or any test environment).
  - Today and the house's items are always there.
  - Money follows the `finance` switch.
  - Tasks and Shopping have no screens yet, so they appear only when their own specs add them.
  - In production with money switched off, the drawer holds Today and the house's items only.
- **AC-1.4** Choosing an item closes the drawer and opens that screen. The drawer also closes with its close button, by tapping outside it, by swiping it back towards its edge, with Escape, or with the phone's back gesture. Closing it without choosing leaves the screen as it was.
- **AC-1.5** While the drawer is open, keyboard focus stays inside it. It starts on the current item and returns to the menu button when the drawer closes.
- **AC-1.6** The "+" button is always visible on members' screens, as a round button at the bottom end corner, above the phone's home indicator when the app is installed. It opens quick add.
  - When only one kind of item can be added (today: an expense), it opens that kind's quick add at once.
  - When there are several, it first asks which kind (expense, task, event, shopping item, as each becomes available).
  - With nothing to add (money switched off in production), there's no "+" button.
- **AC-1.7** The "+" button never covers the last thing on a screen or a form's save button: screens leave room for it at the bottom. Quick add itself doesn't show it.
- **AC-1.8** Screens inside a part of the app (an expense, a bill, money settings) keep the top bar. In place of the menu button, they show "Back" to the screen above them, and the drawer marks their part as current.
- **AC-1.9** Guided setup (the "you", members and money basics steps) shows no menu and no "+", so setup is finished in order. The same goes for screens for visitors: homepage, privacy, terms, sign-in, joining, creating a house and having no house.

### User Story 2 - Using Homi on a computer (Priority: P1)

A member on a laptop sees the navigation as a sidebar that's always there, and screens that use the width. For example, money shows the month's totals and categories beside the list of expenses, not as one long phone column in the middle of the page.

**Why this priority**: The product owner tests, and many households manage money, on a computer. A phone column in the middle of a wide screen made the app feel broken.

**Independent Test**: Sign in at 1440 × 900, move between every part of the app with the sidebar, and check each screen uses the width as described below.

**Acceptance criteria**

- **AC-2.1** At wide widths, the drawer is replaced by a sidebar on the start edge (the right in Hebrew, the left in English). It's always visible and never covers the content. It has:
  - the same items, in the same order and under the same rules, as the drawer (AC-1.2, AC-1.3);
  - the "+" button near the top, labelled ("+ Add", or "+ Expense" while expenses are the only kind), in place of the round button.

  The current part is marked as in AC-1.2. There's no menu button, and the top bar shows only the screen's title, or "Back" on screens inside a part (AC-1.8).
- **AC-2.2** Content sits beside the navigation and is at most 1200 px wide, centred in the space left.
- **AC-2.3** Screens with a list and a summary show them side by side:
  - **Money:** the month's totals, "must or nice", "by category" and bills waiting are beside the month's list of expenses.
  - **A tag's page:** its totals are beside its expenses.
  - **Today:** its cards (setup checklist, bills waiting, payer needed) sit in two columns.
- **AC-2.4** A list of things to manage (bills, income, tags, categories, stores, members, deleted items) is shown as a list or table that uses the width. Each row keeps its main facts on one line where they fit: name, amount, who and when.
- **AC-2.5** Forms (quick add, an expense, a bill, income, a refund, house settings, profile, setup steps) are at most 640 px wide, so lines stay readable. Their own parts may sit side by side where they belong together, such as date and amount.
- **AC-2.6** Visitors' screens (homepage, privacy, terms, sign-in, joining, creating a house, no house) and guided setup stay one column. At wide widths they're centred and framed as a card with the logo, so they look intentional rather than empty.
- **AC-2.7** Between 1024 px and 1440 px nothing overlaps, is cut off or sticks out sideways, and nothing needs sideways scrolling. Below 1024 px, User Story 1's layout applies. Crossing 1024 px (resizing a window, turning a tablet) switches between drawer and sidebar without losing anything typed.

### User Story 3 - Knowing it's working, and that it's fast (Priority: P1)

Whatever a member taps, they see it's working straight away. Screens open and changes save quickly enough that no one wonders whether a tap was missed.

**Why this priority**: In the test, every request took seconds with nothing on screen. "Undo" looked broken because the message closed and the expense stayed deleted for several seconds.

**Independent Test**: On the test address, open each main screen and save a change while timing them. Press "Undo" after deleting an expense and watch it until the expense is back.

**Acceptance criteria**

- **AC-3.1** Within a tenth of a second of any tap that opens a screen or changes something, something on screen shows it's working:
  - a navigation item or link shows the loader or its new screen;
  - a button shows its spinner and can't be pressed twice.
- **AC-3.2** "Undo" in a message keeps the message open, showing that it's undoing ("מבטל…", "Undoing…"), until the change is undone. It then says it's done. If it fails, it says so with the reason. The item reappears on the screen being shown, without a manual refresh.
- **AC-3.3** On the test address and in production, measured as in [ui-ux.md](../../docs/product/ui-ux.md#speed-targets) (a signed-in member, a house with a month of data, a normal phone connection):
  - opening a screen or moving to another part of the app finishes in under **1 second**, 9 times out of 10;
  - saving a change and seeing it on screen finishes in under **1 second**, 9 times out of 10;
  - nothing takes more than 2 seconds.
- **AC-3.4** The speed targets and how they're measured are written in [ui-ux.md](../../docs/product/ui-ux.md#speed-targets). Each release's notes record the measurement.

### User Story 4 - Telling members apart (Priority: P2)

In any list that shows who paid, owns or is responsible for something, a member can tell at a glance which member it is, even when two members' names start with the same letters.

**Why this priority**: In the test, "Admin A" and "Adult A" both showed "AA", so "your avatar" couldn't be checked. Real households often share a family name and first initials.

**Independent Test**: In a house with two members whose initials match, open money's list and an expense, and tell whose each one is without opening anything.

**Acceptance criteria**

- **AC-4.1** Wherever a list shows a member by avatar (who paid, whose income, a bill's payer, members), the member's first name is shown next to the avatar: the first word of their display name. If two current members of the house share that first word, both are shown by their full display name. Avatars keep their initials (product owner, 2026-12-11).
- **AC-4.2** Hovering over an avatar on a computer, or long-pressing it on a phone, shows the member's full name. Screen readers already hear the full name (ui-components.md).

### User Story 5 - Money's sections (Priority: P2)

On money's screens, a member moves between the month, bills, income, tags and money settings with a clear, labelled section bar, not links that wrap.

**Why this priority**: Money is the first part of the app with several sections. How it's done here is how tasks and shopping will do it.

**Independent Test**: Open money on a phone and on a computer, and reach every section from the section bar in one tap.

**Acceptance criteria**

- **AC-5.1** Every money screen shows a section bar under its title with:
  - **Month**;
  - **Bills** (תשלומים קבועים);
  - **Income** (הכנסות);
  - **Tags** (תגיות);
  - **Settings** (הגדרות כסף).

  The current section is marked. Each item is at least 44 × 44.
- **AC-5.2** The section bar never wraps onto a second line:
  - **Narrow:** it scrolls sideways, with the current section scrolled into view, and its edge shows there's more.
  - **Wide:** every section fits.

### Edge Cases

- **Keyboard on a phone:** while the keyboard is open, the "+" button hides so it doesn't sit on top of the field being typed in. It comes back when the keyboard closes.
- **Very narrow phones (320 px):** the drawer covers at most 85% of the width, so the dimmed screen behind it can still be tapped to close it. Long house names and screen titles are cut with "…" rather than wrapping the top bar.
- **Turning a tablet:** the layout switches between drawer and sidebar, an open drawer closes, and nothing typed is lost.
- **English:** everything is mirrored: the drawer and sidebar are on the left, the "+" button is in the bottom right corner, and the section bar scrolls the other way.
- **Reduced motion:** with the phone set to reduce motion, the drawer appears without sliding.
- **A member removed from the house while signed in:** the next screen takes them to "no house", as today (spec 002). No navigation stays behind.
- **Dark mode and every palette:** the drawer, the sidebar, the marked item and the "+" button keep their contrast.
- **Slow connection:** AC-3.1 still holds. If a screen takes longer than the targets, the loader stays and the chosen item is already marked.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every members' screen outside guided setup MUST give access to the app's navigation: a drawer opened from a menu button at narrow widths, an always-visible sidebar at wide widths (AC-1.1, AC-1.2, AC-2.1).
- **FR-002**: Navigation MUST show only the parts of the app that exist and that the release switches allow (AC-1.3). It MUST never link to a screen that would answer "page not found".
- **FR-003**: The "+" button MUST be visible on every members' screen outside guided setup and quick add, and MUST open quick add for the kinds that can be added. It goes straight to quick add when there's one kind, and offers a choice when there are several (AC-1.6, AC-1.7, AC-2.1).
- **FR-004**: Home's buttons for house settings, members, profile and sign-out MUST move to the navigation (AC-1.2, AC-2.1).
- **FR-005**: At wide widths, screens MUST use the width:
  - list and summary side by side;
  - management lists in rows;
  - forms at a readable width (AC-2.2–AC-2.5).
- **FR-006**: Visitors' screens and guided setup MUST stay single-column and centred at every width, with no app navigation (AC-1.9, AC-2.6).
- **FR-007**: Every tap that opens a screen or changes something MUST show it's working within a tenth of a second (AC-3.1). Undo MUST show progress and its outcome (AC-3.2).
- **FR-008**: Opening screens and saving changes MUST meet the speed targets on the test address and in production (AC-3.3). The targets MUST be recorded in the product docs (AC-3.4).
- **FR-009**: Members MUST be distinguishable wherever they appear in lists (AC-4.1, AC-4.2).
- **FR-010**: Money's sections MUST be reached from a section bar that never wraps (AC-5.1, AC-5.2).
- **FR-011**: Everything new MUST follow principle VI:
  - Hebrew first, right-to-left;
  - start and end, never left and right;
  - all text in both languages;
  - every piece built from the shared component library, with new components shown in the `/dev/ui` gallery.
- **FR-012**: Navigation MUST be usable without a mouse or touch:
  - a landmark named "Main navigation";
  - the drawer keeps focus inside while open and gives it back when closed (AC-1.5);
  - every item reachable with Tab, in order, with a visible focus ring;
  - the current item announced as current.

### Key Entities

None. This spec changes how screens are laid out and reached, not what's stored. Which parts of the app are listed is read from the existing release switches.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From any members' screen, any part of the app (Today, Money, the house's items) is reached in **one click** on a computer and **two taps** on a phone (menu, then the item), and any money section in one more. Quick add is **one tap or click** from anywhere.
- **SC-002**: At 1440 × 900, no members' screen is a single phone-width column. Every screen with a list and a summary shows both without scrolling past one to reach the other.
- **SC-003**: The product owner completes the money manual checklist (spec 003, round 2) on a computer and on a phone, with no failure caused by layout or navigation.
- **SC-004**: On the test address and in production, 9 of 10 screen opens and 9 of 10 saves take under 1 second, and none takes more than 2 seconds.
- **SC-005**: In a house with two members whose initials match, a tester identifies whose each of 10 expenses is, without opening any of them, 10 out of 10 times.

## Assumptions

- **Which screens:** "Every members' screen" means those on `main` plus spec 003's money screens (pull request #82). The plan decides the order. Most likely this spec's frame is built on `main` first, and pull request #82 is moved onto it before the product owner tests money again, so money is tested once, in its final layout.
- **Navigation:** the product owner chose a sidebar on computers and a side drawer on phones (2026-12-11), in place of the bottom bar of five tabs that [ui-ux.md](../../docs/product/ui-ux.md#navigation) had as an unconfirmed default. ui-ux.md is updated in this spec's pull request. The parts of the app keep their names, and "Finance" is shown as "Money" (כסף), the word the app already uses.
- **Tasks and Shopping:** not listed until their specs add them (spec 005 for shopping). This spec builds the navigation so adding an item is a small change.
- **Quick add on a computer:** it opens the same quick-add screen as on phones, at form width. A pop-up form over the current screen isn't part of this spec.
- **Speed:**
  - Most of today's delay is distance: the app runs in the United States while the database is in Ireland (eu-west-1). The product owner has moved the app's region on Vercel to Europe (2026-12-11; Dublin matches the database).
  - The plan measures before and after that move, then removes unneeded trips to the database where the targets still aren't met.
  - No new paid service is needed.
- **Constitution:** principle VI ("designed for a phone held in one hand first, then scaled up") already allows this.
  - The testing line ("end-to-end tests at phone size") changes to "at phone and desktop size".
  - The plan proposes that amendment for the product owner's approval.
- **Out of scope:**
  - Restyling the screens (spacing, type sizes, cards, colours): a separate spec once this frame is in place, so the product owner judges the screens in their final layout (product owner, 2026-12-11).
  - New Today content (appointments, budget, renewals).
  - Events and documents.
  - A tablet-specific layout.
  - Notifications.
