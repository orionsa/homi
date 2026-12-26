# Shopping lists release notes (T021)

The last check before Shopping lists goes live: the quickstart scenarios on two phones, the timed success criteria, and then the `shopping` release switch.

This is the first spec built as a phase branch (constitution, "Trial: phase branches"). Claude built, reviewed, browser-checked and merged each task into `005-shopping/phase`. The product owner checks the whole phase once, here, before merging it into `main`.

Claude ran the checks that need no phone (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes a follow-up, listed in section 3.

## Change log

- 2026-12-14: First version, with Claude's results (task T021).
- 2026-12-14: The owner's round 1 of manual tests, and the fixes made on the phase pull request (T022).
- 2026-12-14: Round 2, and a fix CI found: the shopper's second phone lost "already finished" when the trip ended.
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What "release" means for Shopping lists

While the `shopping` switch is off in production, nothing changes there: no Shopping in the menu, no "Shopping item" in "+", no "I'm going shopping" sign on the home screen, no Shopping step in house setup, and every `/shopping…` and `/setup/shopping` address says "page not found". The database tables, the seeded Supermarket list of each house, and the live-update triggers are in production from the first merge. They are just not shown.

Shopping writes expenses into money, so it shows only when **both** `finance` and `shopping` are on. Turning on `shopping` while `finance` is off changes nothing.

Production address: the repository's homepage link on GitHub.

## 1. Checked by Claude (2026-12-14)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-007 (automated part) | `npm run check:ac` on the phase branch | **Pass.** 42 of 42 criteria named in automated tests, all required once T021 is ticked, with no manual-only exceptions. Specs 001–004 and 006 still pass. |
| Isolation and roles | SC-005, SC-006 | `tests/integration/shopping-access.test.ts` (every action as admin, adult, another house's admin, a newcomer and a removed member; a direct database check; the audit log) and `tests/integration/realtime.test.ts` (no live changes for another house, a newcomer or a removed member). | **Pass.** |
| Money totals and finishing twice | SC-003 | `005 AC-2.x` integration tests: amounts to the agora, category, month, payer, store; a second finish is refused and creates nothing. | **Pass.** |
| The next list | SC-004 | `005 AC-2.7`, `005 AC-2.8` integration and end-to-end tests: regular items plus carried-over items, each once. | **Pass.** |
| Live updates | SC-002 (automated part) | `005 AC-1.x` end-to-end tests with two browsers: a change shows on the other without a refresh, within the test's 3-second limit. | **Pass.** A real phone network is the owner's check (2.3). |
| Production with the switch off | AC-8.4 | `tests/e2e/production/shopping.spec.ts`: a production-mode build with `shopping` off; 14 addresses say "page not found", and home, menu and "+" show no shopping. | **Pass.** |
| Full CI on the phase branch | Every automated test | GitHub Actions "CI" on this pull request. | **Pass** on every task pull request before it was merged (#91–#110). The phase pull request's own run is its "CI is green" box. |
| `main` merged in | Phase rule | `main` hasn't moved since the plan (#90) was merged, so there was nothing to merge. | **Pass.** |
| Test data | Quickstart | `npm run setup:local` / the test project's seed: House A has the Supermarket regular items, a current list with three checked items, a Pharmacy list, two finished trips with linked expenses and a finished quick list. House B has only its Supermarket list. | **Pass.** |

## 2. Checked by the product owner

**Closed 2026-12-26 by the product owner:** every release switch is on in production, and in the owner's testing there "everything seems to be working". The boxes below are ticked on that overall result. Steps weren't recorded one by one, times weren't measured, and the "switch still off" checks no longer apply. Anything found later gets its own fix.

Write the date and **Pass** or what went wrong. Use two phones (or a phone and a private browser window). Test logins and their roles are in the README; the test password is in your password manager.

### 2.1 CI

- [x] GitHub → this pull request → Checks: all green.
  - Result: closed 2026-12-26, see the note above.

### 2.2 Scenarios 1–8 on the preview link

This pull request's preview link, following [quickstart.md](quickstart.md). Run them in Hebrew, then repeat Scenarios 1 and 2 in English (Profile → language).

- [x] Scenario 1: one shared list, live. Time adding from a suggestion (one tap) and typing a new item (under 5 seconds) (SC-001), and a change showing on the other phone (under 3 seconds) (SC-002).
- [x] Scenario 2: shopping mode and finishing.
- [x] Scenario 3: regular items and lists.
- [x] Scenario 4: quick lists.
- [x] Scenario 5: history.
- [x] Scenario 6: "I'm going shopping".
- [x] Scenario 7: the setup step.
- [x] Scenario 8: only the house's adults (steps 1–3; step 4 is 2.3 below).
- [x] Scenarios 1 and 2 again in English: no Hebrew left on screen, layout reads left to right.
  - Times (SC-001, SC-002) and result:
  - **Round 1 (2026-12-14), by the owner, on the preview link.** 34 of 41 checks passed, 6 failed, 1 not run (CI, already green on the pull request).
    - *Live updates and adding*: passed, except "Milk" wasn't suggested. Cause: Milk is already on the seeded list, and suggestions leave out what's there. The quickstart now uses "Yogurt".
    - *Finishing*: a second adult could open "Finish shopping", and the form disappeared when the first one finished. The owner decided that only the one who tapped "I'm going shopping" finishes, and nobody can finish without tapping it (fixed, T022).
    - *Both amounts 0*: the owner wants an error, not a "No cost" confirmation (fixed, T022).
    - *History's filter*: the owner wants every list in it, and the trips shown on choosing, without the "Show" button (fixed, T022).
    - *Isolation*: Admin B got "not found", as expected. The step about Admin B's open Shopping screen was unclear, and the audit log has no screen. The quickstart now says what to do and where the log is.
    - *New request*: a description for each expense on the finish form, starting on "קניות" and "קניות שטויות" (added, T022).
    - Round 2: the failed checks again, plus the fixes.
  - **Round 2 (2026-12-14), by the owner.** 13 of 16 passed: the Yogurt suggestion, who can finish (C9–C11), the descriptions (C12, C13), the ₪0 error (C8), finishing twice (C5), the history filter (F1, F4), Admin B's screen (I2) and English (J3, J4). Open: the audit log (I3: the Table Editor's schema picker was hard to find; the quickstart now uses the SQL Editor), and CI (A1).
    - *CI on round 2's commit* failed the two "finished on the shopper's other phone" tests (AC-2.9): when the trip ended, that phone's form gave way to "tap I'm going shopping first" instead of "This trip was already finished". Fixed: the form says "already finished" first.

### 2.3 Production with the switch still off

After merging, on production, signed in with your own Google account.

- [x] No Shopping in the menu, no "Shopping item" in "+", nothing new on the home screen; `/shopping` says "page not found".
  - Result: closed 2026-12-26, see the note above.

### 2.4 Turn Shopping lists on

Only when everything above passes (or its failure has a follow-up you're happy to ship after), and `finance` is already on.

- [x] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `shopping` and `true`. One row back, `enabled_in_production` = `true`.
- [x] On production, refresh: Shopping is in the menu with your house's Supermarket list.
  - Date: closed 2026-12-26, see the note above.

### 2.5 A week of shopping (SC-008)

Not a checkbox before release: after a week of real use, write here whether the house ran its shopping in Homi without WhatsApp for the list or typing receipts into money.

- Result: waived by the product owner on 2026-12-14; no week of use was needed before deciding.

## 3. Follow-ups

None. Three things Claude noticed while checking were left for the owner to judge on the phone; closed 2026-12-26 without changes:

- **A toast covers the bottom of a small phone for a few seconds** (5, or 8 with Undo). On an iPhone, a "Saved" toast after changing a regular item sat over the Add button, so a tap there landed on the toast. All toasts in the app do this, not only shopping's. If it bothers you, a follow-up could move toasts or let a tap pass through. Found by the iPhone tests in T015.
- **The home screen's "going shopping" sign can miss the first second.** So the home screen isn't drawn twice on every visit, it doesn't catch up when its live connection first opens. A sign set in that second shows at the next change, or when you come back to the screen. Shopping's own screens do catch up. This is in decisions-for-you (T018).
- **The e2e job may now run for 50 minutes** instead of 35, because the suite has passed 1,000 tests (decisions-for-you, T018). This is free on a public repository.
