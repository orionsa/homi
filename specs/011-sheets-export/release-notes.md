# Google Sheets export release notes (T018)

The last check before the export goes live, and then the `export` release switch.

## Change log

- 2026-12-25: First version (task T018). The nightly refresh hasn't run with real Google yet (see "Not checked yet").
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What's new

- **Export to Google Sheets**, in Money → Settings: each adult connects their own Google Drive, and "Export now" puts all of the house's money in a new spreadsheet there. It has an About tab, an Overview, and a tab for each month with its expenses, income and totals.
- **Keep it up to date:** Homi refreshes the spreadsheet every night after 03:00. It rewrites only its own tabs; tabs you add stay. Exporting again moves this to the new spreadsheet, and the earlier one stays as it was.
- **When it can't be updated**, only the adult whose spreadsheet it is gets told: at once when the spreadsheet or Homi's access is gone, and after three failed nights in a row for anything temporary. There's a new "Google Sheets export" setting in Profile → Notifications.
- **Disconnect Google Drive** at any time. Leaving the house or being removed does the same. The spreadsheets stay in the person's Drive.
- **Deleting a house** that has money offers an export first.
- **The privacy page** says what's exported, what Homi can use, and how to stop. This part went live with T016.

## What you turn on

In this order:

1. **Three settings in Vercel, for Production:** `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` and `GOOGLE_TOKEN_KEY`, with [part 9.5 of the setup guide](../../docs/runbooks/accounts-setup.md#95-add-them-to-vercel). Add all three in one go: with only some of them, the app refuses to start. The token key must be a different one from Preview's. Check too that the "Homi Drive" client lists your production address (part 9.3).
2. **Redeploy production.** Homi should work as before, with no sign of the export.
3. **`export`** in production, with the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod`. `finance` must be on as well. Check in the same list that `notifications` is on: without it, nobody is told when a copy stops.

While `export` is off, production has no row in Money settings, no offer when deleting a house and no notification setting. The pages answer "page not found", and nothing is refreshed.

## Good to know

- **Don't test with the Google account that holds the nightly backups.** Removing Homi in a Google account removes everything in the Homi project there, so it can stop the backup too. "Disconnect Google Drive" in Homi is safe: Homi only forgets its own access. If the backup does stop, [part 6.2](../../docs/runbooks/accounts-setup.md#62-google-drive-access-for-the-backup-job) reconnects it.
- **It's a readable copy, not a replacement for the nightly backup.** It holds money only, and Homi can't read it back.
- **Up to 10 years** are exported. Money dated earlier is usually a mistyped year: the screen names the month, and a kept spreadsheet waits until the date is corrected.
- **Whoever can open the spreadsheet sees all of the house's money.** Homi never shares it; the adult can.

## 1. Checked by Claude (2026-12-25)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-006 (automated part) | `npm run check:ac` on `main` (c9df0e1) | **Pass.** 41 of 41 criteria named in automated tests. Earlier specs still pass. |
| Totals to the agora | SC-001 | `tests/integration/google-export.test.ts` (every seeded month) and `finance-export.test.ts` | **Pass** (CI on #161). |
| A copy never fails silently | SC-004 | `tests/integration/google-failures.test.ts` | **Pass** (CI on #161). |
| Isolation and secrecy | SC-005 | `tests/integration/google-access.test.ts`, `isolation.test.ts`, `supabase/tests/google.test.sql`, `tests/e2e/export.spec.ts` | **Pass** (CI on #161). |
| Production with the switch off | AC-6.7 | `tests/e2e/production/export.spec.ts` and the release-gate tests | **Pass** (CI on #161). |
| Every automated test, iPhone browser included | | GitHub Actions on #161 (3a8e47a) | **Pass.** |

All of these use a fake Google.

### Not checked yet

Only real Google can show these. Section 2 covers them.

- **The nightly refresh** (SC-003), and that a duplicated tab and your own formulas survive it.
- **That a refresh runs to its end on Vercel.** Supabase stops waiting for the job's answer after 10 seconds; the job should carry on.
- **Speed** (SC-002): an open spreadsheet within 2 minutes of opening the export screen, and "Export now" in under a minute for 3 years of money. The seeded house has fewer months than that.

## 2. Checked by the product owner

- On the preview link: [quickstart.md](quickstart.md), scenarios 1 and 4, in Hebrew and English, at phone size and on a laptop window.
- Overnight, on the fixed test address: scenario 2, and scenario 3 up to its step 4 if you have the nights for it. Scenario 3 can also be done locally with the fake Google.
- After turning it on in production: connect, export and tick "Keep this spreadsheet up to date". The next morning, the export screen shows a time after 03:00, and the nightly backup still ran (GitHub → Actions → Backup).

In [pre-production checks](../../docs/pre-production-checks.md), for your next round on a real phone: connecting Google Drive, and opening the spreadsheet, from the installed app.

- Date and result: **2026-12-26, closed by the product owner:** the switch is on in production, and in the owner's testing there "everything seems to be working". This is an overall result: the scenarios weren't recorded one by one. The first nightly refresh in production hadn't run yet when this was written: the export screen shows a time after 03:00 the next morning if it worked.

## 3. Follow-ups

*(None yet.)*
