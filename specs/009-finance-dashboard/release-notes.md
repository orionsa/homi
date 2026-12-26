# Finance dashboard and budgets release notes (T019)

The last check before the dashboard and monthly budgets go live, and then the `dashboard` release switch.

## Change log

- 2026-12-18: First version (task T019), without speed measurements at the product owner's request.
- 2026-12-19: T020 built: the old month summary is removed in its own pull request, merged once `dashboard` is on in production.
- 2026-12-19: The owner's first round (section 2) and its follow-up (section 3).
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What's new

- **Monthly budgets:** adults set a budget per category from Money → Settings → Budgets, from a month on. Changing one never rewrites past months.
- **Budget alerts:** when a category's spending this month reaches 80% and then 100% of its budget, every adult gets a notification, once each per month.
- **The dashboard** on Money: the month's tiles, where the money went (pie and list), must vs. nice-to-have, budgets, the trend, stores, tags and upcoming large bills.
- **More views:** comparing a month with the one before or the same month last year, one category over time, charts on a tag's page, and the year at a glance.
- **Today** shows "This month: ₪… of ₪… budgeted" when the house has budgets.
- Only the house's adults see any of it; kids and other houses see nothing.

## What you turn on

- **`dashboard`** in production, with the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod`. While it's off, `/money` shows spec 003's old month summary and nothing above exists in production.
- **`notifications`** must already be on for budget alerts to arrive (spec 008). Without it budgets and the dashboard still work, but no alert is sent.

## What comes after (T020)

Once `dashboard` is on in production, T020 removes the old month summary: `/money` then always draws the dashboard. The `dashboard` switch row stays (switches are never deleted).

## Speed (SC-002)

**Not measured.** The product owner decided on 2026-12-18 to judge the dashboard's speed by using it on the preview rather than by running `npm run measure:speed`. If something feels slow, it becomes a follow-up in section 3.

## 1. Checked by Claude (2026-12-18)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-007 (automated part) | `npm run check:ac` on `main` (ad250ac) | **Pass.** 65 of 65 criteria named in automated tests, with no manual-only exceptions. Specs 001–008 still pass. |
| Same numbers everywhere | SC-003, SC-009 | The dashboard, comparison, category and year tests check every figure against spec 003's month totals, to the agora (CI on #138–#140). | **Pass.** |
| Isolation and roles | SC-006 | `tests/integration/isolation.test.ts` (the budget tables) and `tests/integration/finance-access.test.ts` (T018's access sweep), CI on #140. | **Pass.** |
| Production with the switch off | US8 | `tests/e2e/production/money.spec.ts`: a production build with `dashboard` off shows the old summary and none of the new screens. | **Pass** (CI on ad250ac). |
| CI on `main` | Every automated test | GitHub Actions on ad250ac | **Pass.** Every job green, including the production migration. |

## 2. Checked by the product owner

On the preview link, as you like: use the app as a house would, in Hebrew and English, at phone size and on a laptop window. [quickstart.md](quickstart.md) has the full tour if you want a guide. Write down anything that looks or feels off in section 3.

After merging: turn on `dashboard` in production and open Money there.

- Date and result: **2026-12-19, round 1** (locally, seeded House A and B; then production). 36 checks passed: budgets, the dashboard, comparison, category, tag and year views, Today, House B, English, production with `dashboard` off and then on. Four failed:
  - **B3, B6** (the 100% alert, and a jump straight past 100%): the alert was in the notifications list, but no Chrome notification came. A real gap: money's actions left sending to the once-a-minute job, which never runs locally. Fixed, see section 3.
  - **B7** (a ₪500 expense dated last month): the checklist was unclear; it's an expense, not a budget. Budgets can't be set for past months by design (AC-1.2, AC-1.3). Quickstart reworded.
  - **C7** (the seeded refund): the quickstart named the wrong category. It's the winter coat in Clothes. Quickstart corrected.
  - B3, B6, B7, C7 again, and production after T020 (#142) was merged: **closed 2026-12-26** on the owner's overall result in production, without repeating each one on record.

## 3. Follow-ups

- **Budget alerts reach phones right away** (2026-12-19, from B3 and B6): every money action now ends with `afterMoneyChange()`, which also sends the house's due notifications right after the response, as tasks and shopping do. In production the minute job already met SC-004; now alerts arrive within seconds there and locally too.
