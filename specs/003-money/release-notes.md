# Money release notes (T026)

The last check before money goes live: the quickstart scenarios, the timed success criterion, and then the `finance` release switch.

Claude ran the checks that need no sign-in to production (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes a follow-up, listed in section 3.

## Change log

- 2026-12-18: First version, with Claude's results (task T026).
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What "release" means for money

While the `finance` switch is off in production, nothing changes there: no Money in the menu, no "Expense" in "+", no "Money basics" step on the home checklist, and every `/money…` address says "page not found". The database tables and the hourly `finance-income` job are in production from the first merge. While the switch is off the job adds nothing.

Shopping (spec 005) writes expenses, so it also needs `finance` on. Tasks' "Did this cost anything?" (spec 007) is offered only when `finance` is on.

Production address: the repository's homepage link on GitHub.

## 1. Checked by Claude (2026-12-18)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | Every criterion | `npm run check:ac` on `main` (69bd7f5) | **Pass.** 62 of 62 criteria named in automated tests, with no manual-only exceptions. Specs 001–008 still pass. |
| Month totals | SC-002 | `tests/integration/finance-summary.test.ts` on the seeded month: spread bills, estimates and refunds, to the agora. | **Pass** (CI on `main`). |
| Isolation, roles, audit | SC-005, SC-006, AC-9.1–9.4 | `tests/integration/finance-access.test.ts`, `isolation.test.ts` and `supabase/tests/finance.test.sql`: the tests named `003 AC-9.x` (T025's sweep). | **Pass** (CI on `main`). |
| Production with the switch off | AC-9.5 | `tests/e2e/production/money.spec.ts`: a production-mode build with `finance` off; the menu, "+" and home show no money, and every money address says "page not found". On the real production site, signed out, `/money`, `/money/bills` and `/money/new` send you to sign-in, as every app page does. | **Pass.** The signed-in check on the real site is yours (2.3). |
| CI on `main` | Every automated test | GitHub Actions "CI" on 69bd7f5: green. | **Pass.** |
| The hourly job in production | `finance-income` | Scheduled at 5 minutes past every hour by migration 0013. Claude has no access to the production database, so whether it ran is your check (2.3). | **Not checked by Claude.** |

## 2. Checked by the product owner

**Closed 2026-12-26 by the product owner:** every release switch is on in production, and in the owner's testing there "everything seems to be working". The boxes below are ticked on that overall result. Steps weren't recorded one by one, times weren't measured, and the "switch still off" checks no longer apply. Anything found later gets its own fix.

Write the date and **Pass** or what went wrong. Use your laptop: one normal browser window and one private window, signed in as two different test logins (dev tools set to a phone size for the phone look). Test logins and their roles are in the README; the test password is in your password manager.

### 2.1 CI

- [x] GitHub → this pull request → Checks: all green.
  - Result: closed 2026-12-26, see the note above.

### 2.2 Scenarios 1–9 on the preview link

This pull request's preview link, following [quickstart.md](quickstart.md). Every switch is on there. Run them in Hebrew, then repeat Scenarios 1 and 2 in English (Profile → language).

- [x] Scenario 1: add an expense. Time quick add from tapping "+ Expense" to saved: under 5 seconds (SC-001).
- [x] Scenario 2: the month's totals.
- [x] Scenario 3: recurring bills.
- [x] Scenario 4: income.
- [x] Scenario 5: refunds.
- [x] Scenario 6: tags.
- [x] Scenario 7: categories and stores.
- [x] Scenario 8: Money basics.
- [x] Scenario 9: isolation, step 1 (step 2 needs the local database; the audit tests cover it in CI).
- [x] Scenarios 1 and 2 again in English: no Hebrew left on screen, layout reads left to right.
  - Time (SC-001) and result: closed 2026-12-26, see the note above.

### 2.3 Production with the switch still off

On production, signed in with your own Google account.

- [x] No Money in the menu, no "Expense" in "+"; `/money` says "page not found".
  - Result: closed 2026-12-26, see the note above.
- [x] The hourly job ran and added nothing. In the Supabase dashboard, project **`homi-prod`** → SQL Editor → New query, paste and run:

  ```sql
  select job, last_finished_at, last_status from platform.job_runs where job = 'finance-income';
  select count(*) as income_entries from finance.income_entries;
  ```

  Expect `last_status` = `ok` within the last hour, and `income_entries` = 0.
  - Result: closed 2026-12-26, see the note above.

### 2.4 Turn money on

Only when everything above passes (or its failure has a follow-up you're happy to ship after).

- [x] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `finance` and `true`. One row back, `enabled_in_production` = `true`.
- [x] On production, refresh: Money is in the menu, and "+" offers Expense.
  - Date: closed 2026-12-26, see the note above.

### 2.5 A first real month (SC-009)

Not a checkbox before release: after entering a full month (bills, income and day-to-day spending), write here whether Homi's month totals match what the Sheet would have said.

- Result: closed 2026-12-26, see the note above.

## 3. Follow-ups

None yet.
