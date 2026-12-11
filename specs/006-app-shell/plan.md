# Implementation Plan: App shell, navigation and desktop layout

**Branch**: `006-app-shell/plan` (planning); each task gets `006-app-shell/<task-id>` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-app-shell/spec.md` (approved and merged 2026-12-11, PR #83)

## Summary

Give every members' screen one frame, and make the app fast enough that nobody wonders whether a tap was missed.

**The frame:**

- **On phones:** a top bar with a menu button that opens the navigation as a drawer from the start edge, and a floating "+" for quick add.
- **On computers (1024 px and up):** the same navigation as an always-visible sidebar, and screens that use the width:
  - list and summary side by side;
  - management lists in rows;
  - forms at a readable width.
- **Telling members apart:** first names next to avatars.
- **Feedback:** every tap shows it's working at once, and "Undo" shows its progress.
- **Money:** a section bar.

**How:**

- **Speed first.** Pin the server region next to the database (R1), then measure. Code changes to make fewer database trips come only if the measurements still miss the targets (R2).
- **The frame is a layout, not a page.** The members' screens move into a route group whose layout draws it. Guided setup and visitors' screens stay outside, and no address changes (R5).
- **New pieces live in `@/ui`,** each in the gallery:
  - the drawer, on the Radix dialog already used (R3);
  - the sidebar, the top bar and the "+" button;
  - the section bar (R8);
  - the width pieces (R7).
- **The switch between drawer and sidebar is CSS only,** so the first paint is right at every width (R4).
- **One list says what the navigation shows,** filtered by the release switches (R6).
- **Tests at desktop size** join the phone ones for the frame (R11), with a constitution amendment in this pull request.
- **Money moves onto the frame inside its own pull request (#82),** after this frame is on `main`. So the owner tests money once, in its final layout.

No new package, no new service, no database change.

Decisions and their reasons: [research.md](research.md). Navigation and component contracts: [contracts/navigation.md](contracts/navigation.md), [contracts/ui-components.md](contracts/ui-components.md). Data: [data-model.md](data-model.md) (none stored). Manual validation: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24: unchanged

**Primary Dependencies**: unchanged. Next.js 16 (route groups, `loading.tsx`, `useLinkStatus`), React 19, Tailwind 4 (`lg` = 1024 px), Radix UI (Dialog for the drawer), next-intl 4, lucide icons. No new packages.

**Storage**: none new. The navigation reads the existing `platform.release_switches` and the house's name and emoji.

**Testing**:

- Vitest:
  - pure functions: the navigation list and its filtering, `memberLabels`, the drawer's swipe arithmetic;
  - components in the gallery tests.
- Playwright:
  - **New `desktop-he` and `desktop-en` projects** (1440 × 900) run `tests/e2e/shell/`.
  - **Phone projects** run it too, plus 320 px checks.
- Test names start with `006 AC-x.y`.
- **Speed (AC-3.3)** is measured with `scripts/measure-speed.ts` against the test address and recorded in the pull requests and release notes. It's a manual-only exception with its reason in tasks.md.

**Target Platform**: phones (iOS Safari 17+, Android Chrome), installed or in the browser; and desktop browsers (Chrome, Safari, Firefox, Edge, current versions) from 1024 px wide.

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals** (spec AC-3.3, measured as in R12):

- opening a screen in under 1 s, 9 times out of 10;
- saving a change and seeing it in under 1 s, 9 times out of 10;
- nothing over 2 s;
- something on screen within 0.1 s of any tap.

**Constraints**:

- Start and end only, never left and right; Hebrew first.
- `main` releasable after every merge, without a release switch (R13): each task leaves every screen complete.
- No address changes.
- Free tiers.

**Scale/Scope**:

- About 12 members' screens on `main` today, plus about 20 money screens in #82.
- Seven new UI pieces: `NavDrawer`, `SideNav`, `TopBar`, `QuickAddButton`, `SectionTabs`, `PageBody` / `Columns` / `FormWidth`, `CenteredCard`.
- One pure helper, `memberLabels`.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to [ui-ux.md](../../docs/product/ui-ux.md#navigation), updated with spec 006. Speed targets and how they're measured are added to ui-ux.md in T001 (spec AC-3.4). | Pass |
| II. Module boundaries | The navigation list and the frame live in the app layer (`src/app/(app)/(shell)/`), not in a module (R6). No module changes, except where R2 is needed: then a single request-wide read for release switches in `src/lib/release.ts`. | Pass |
| III. Data safety | No data changes. | Pass |
| IV. Every acceptance criterion tested | Every criterion maps to a test named `006 AC-x.y` and a quickstart step. AC-3.3 (speed over the real network) and AC-3.4 (release notes record it) are manual-only exceptions with reasons and the closest automated check (R12). | Pass |
| V. Simplicity and zero cost | No new package. The drawer is built on Radix, already used. The speed code changes (R2) happen only if measurements need them. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | Phone layout first, then the sidebar from 1024 px. Every new piece is in `@/ui` and the gallery. Start/end layout; both languages. **Amendment proposed:** the testing line becomes "end-to-end tests at phone and desktop size" (R11); version 2.0.0 → 2.1.0. | Pass, with the amendment for approval |
| VII. Reviewable by a human | Seven tasks, one pull request each (or batched if the owner asks, as for money). Moving files into the route group is its own commit with no other change. | Pass |
| VIII. Public repository, production-ready | No secrets; the speed script reads the bypass value and test password from `.env.local` only, and refuses production. No release switch: each task is whole (R13). | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **No release switch for the frame** (R13). Each task changes production's layout as soon as you merge it. The first task that shows the frame (T003) is complete on its own: navigation everywhere, and home's buttons moved into it.
2. **Money's layout is done inside the money pull request (#82),** not as a separate pull request after money merges. #82 is moved onto the new frame first, then you test money once, on a phone and on a computer.
3. **Speed:**
   - **Region in a file:** the region goes into the repository (`vercel.json`, Dublin), so it can't drift back.
   - **Measuring:** I measure with a script against the test address. For that I need Vercel's "Protection Bypass for Automation" value in my `.env.local`: the same value the test project's jobs already use (accounts-setup guide, part 4.6). I'll ask you for it when T001 starts.
   - **Production:** it has no test logins, so you time a few screens there by hand, with the steps in the release notes.
4. **Constitution amendment** (2.1.0): end-to-end tests at phone **and desktop** size. It's in this pull request for your approval.

## Build order

Each task is one pull request against `main`, unless noted. "Covers" lists the spec's acceptance criteria.

1. **T001 — Region and measuring.**
   - `vercel.json` with Dublin.
   - `scripts/measure-speed.ts`.
   - Numbers before and after the region change.
   - ui-ux.md speed targets.
   - Decision-log entry.
   - Covers AC-3.3 (manual-only), AC-3.4.
2. **T002 — The new UI pieces.**
   - `NavDrawer` (swipe, back gesture), `SideNav`, `TopBar`, `QuickAddButton`, `SectionTabs`, `PageBody` / `Columns` / `FormWidth`, `CenteredCard`, `memberLabels`.
   - The toast store's `updateToast` and the in-toast action button.
   - Each in the gallery, with tests.
   - New desktop Playwright projects.
   - ui-components.md.
   - Covers component-level parts of AC-1.4, AC-1.5, AC-4.2, AC-5.2, FR-011, FR-012.
3. **T003 — The frame.**
   - Move members' screens into `(shell)` (one commit, files only).
   - The shell layout.
   - The navigation and quick-add lists (R6) with switch filtering.
   - Home's buttons move into the navigation.
   - Setup and visitors' screens stay outside; visitors' screens use `CenteredCard`.
   - Covers AC-1.1–AC-1.9, AC-2.1, AC-2.6, AC-2.7, FR-001–FR-004, FR-006, FR-012.
4. **T004 — Wide screens on `main`.**
   - Home's cards in two columns.
   - Members as rows with first names.
   - House settings, profile and the kid form at form width.
   - Layout checks at 1024, 1280 and 1440 px.
   - Covers AC-2.2–AC-2.5 (for these screens), AC-4.1 (members), FR-005, SC-002.
5. **T005 — Feedback.**
   - Navigation items pending at once.
   - A check that every form's submit shows its spinner.
   - Undo keeps its toast and shows progress.
   - Slowed-network browser tests.
   - Covers AC-3.1, AC-3.2, FR-007.
6. **T006 — Fewer database trips (only if T001's numbers after the region change miss the targets).**
   - R2's steps in order, measured after each.
   - If it isn't needed, the task is closed with the numbers that show why.
   - Covers AC-3.3 (manual-only), FR-008.
7. **T007 — Money on the frame.** Done in PR #82, after T003–T005 are on `main`:
   - #82 is updated from `main`, and money's screens move into `(shell)`.
   - Money gets its navigation and quick-add entries.
   - Columns for the month and tags.
   - Rows for bills, income, categories, stores and deleted items.
   - `SectionTabs` on every money screen.
   - First names in money's rows.
   - Undo with progress.
   - Covers AC-2.3, AC-2.4, AC-4.1 (money), AC-5.1, AC-5.2, SC-003, SC-005. Spec 006's tasks.md ticks it in #82.

Then the owner tests money (round 2 of its checklist, on a phone and on a computer). Release notes for the frame record the speed numbers (AC-3.4).

## Project Structure

### Documentation (this feature)

```text
specs/006-app-shell/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R13
├── data-model.md        # no stored data; the navigation's in-memory shapes
├── quickstart.md        # validation scenarios
├── contracts/
│   ├── navigation.md    # what's listed, in what order, by which switch; quick-add kinds
│   └── ui-components.md # the new @/ui pieces and their props
├── checklists/requirements.md
└── tasks.md             # next step (/speckit-tasks)
```

### Source Code (repository root)

New or changed in this spec:

```text
vercel.json                               # regions: ["dub1"] (T001)

scripts/
└── measure-speed.ts                      # R12 (T001); refuses production

src/ui/
├── components/
│   ├── NavDrawer.tsx                     # R3: Radix dialog from the start edge, swipe, back
│   ├── SideNav.tsx                       # the sidebar from lg
│   ├── NavList.tsx                       # the items, shared by drawer and sidebar
│   ├── TopBar.tsx                        # title, menu button (under lg) or Back
│   ├── QuickAddButton.tsx                # floating "+" under lg; labelled button in the sidebar
│   ├── SectionTabs.tsx                   # R8
│   ├── PageBody.tsx                      # PageBody, Columns, FormWidth (R7)
│   ├── CenteredCard.tsx                  # visitors' screens and setup (AC-2.6)
│   ├── MemberRow.tsx                     # + the first-name label (R9)
│   ├── Avatar.tsx                        # + full name on hover or long press (AC-4.2)
│   └── Toast.tsx                         # action as our own button; pending state (R10)
├── member-labels.ts                      # memberLabels (R9), next to initials.ts
├── toast-store.ts                        # + updateToast (R10)
├── primitives/sheet.tsx                  # + side "start"
└── index.ts                              # exports

src/app/
├── (app)/
│   ├── (shell)/                          # NEW route group: every members' screen with the frame
│   │   ├── layout.tsx                    # draws the frame; reads house, switches, quick-add kinds
│   │   ├── navigation.ts                 # the lists (R6) and their filtering
│   │   ├── navigation.test.ts
│   │   ├── loading.tsx                   # moved from (app)
│   │   ├── page.tsx                      # home (moved), buttons removed, Columns
│   │   ├── members/…  profile/…  settings/…   # moved, PageBody / FormWidth / rows
│   ├── setup/…                           # stays outside the frame; CenteredCard
│   └── layout.tsx                        # unchanged: requireMember
├── (public)/…  (auth)/…  join/…  new-house/…  no-house/…   # CenteredCard at wide widths
└── dev/ui/sections/…                     # gallery sections for the new pieces

messages/he.json, messages/en.json        # navigation, top bar, undoing texts

tests/e2e/
├── shell/                                # run by phone AND desktop projects (R11)
│   ├── navigation.spec.ts                # drawer, sidebar, order, switches, keyboard
│   ├── quick-add.spec.ts                 # "+" everywhere, not in setup, not when nothing to add
│   ├── layouts.spec.ts                   # every screen at 320, 1024, 1280, 1440
│   └── feedback.spec.ts                  # slowed network: pending marks, Undo progress
└── gallery.spec.ts                       # + the new pieces

playwright.config.ts                      # + desktop-he, desktop-en

.specify/memory/constitution.md           # 2.1.0: testing at phone and desktop size (this PR)
docs/product/ui-ux.md                     # speed targets and measuring (T001)
docs/architecture/architecture.md         # change log; the frame and route group (T003)
docs/architecture/ui-components.md        # the new pieces (T002)
docs/architecture/decisions.md            # region; drawer on Radix; desktop test projects
```

**Structure Decision**: as before, a single Next.js app with modules in `src/modules/` (unchanged here), UI in `src/ui/`, and screens in `src/app/`. The frame is a route group layout in the app layer (R5, R6).

## Complexity Tracking

Empty: no constitution deviations.
