# Quickstart: checking the Google Sheets export by hand

The whole tour, for the release. Each task's pull request has its own "How to test".

## Before you start

- **Where:**
  - **A preview link**, with the Google settings in Vercel's Preview environment (plan, "Owner actions"). This is the only place to try real Google before release.
  - **Or locally:** `npm run dev` after `npm run db:reset && npm run seed`. Start the fake Google first, in its own terminal: `npm run fake:google`. Its "Allow / Cancel" page stands in for Google's, and nothing reaches a real Drive.
- **Seed:** House A's seeded months of money (spec 003 and 009): refunds, spread bills, expected and estimated bills, budgets, tags and a former member's expenses. This spec adds no seed of its own.
- **Two browsers:** House A's first and second adult (test logins from your own `.env.local`), and a House B login for the isolation check.
- **A Google account** you don't mind Homi creating a spreadsheet in. **Not the one that holds the nightly backup:** scenario 3 removes Homi's access in the Google account, which would stop the backup too (research R4).
- **The job by hand:** locally, `npm run job -- google-sheets-refresh`. A spreadsheet is refreshed once a night, so run `npm run google:next-night` before each run to make it the next night. The hourly run on the test project calls the fixed test address, so it uses the code already merged into `main`, not an open pull request's.

## Scenario 1: Export now (US1, US2)

1. As adult 1, open Money → Settings → "Export to Google Sheets". It says what's exported, where, and that Homi sees only the files it creates. Tap "Connect Google Drive".
2. On Google's screen, cancel: back on the screen with "Not connected". Connect again and allow. It now says "Connected as <your address>".
3. Tap "Export now". Within about a minute: "Your spreadsheet is ready", with "Open in Google Sheets".
4. Open it. The tabs are About, Overview, then one per month, oldest first, ending with this month. In Hebrew it runs right to left.
5. Open a month with a refund (the seeded winter coat in Clothes). Its row shows paid, refunded and final cost. The Clothes total uses the final cost.
6. Compare that month's totals with Money's dashboard for the same month: income, expenses, left, must and nice-to-have are the same to the agora.
7. In this month's tab, an expected bill says "Expected" and an estimated one "Estimate". The totals say how much is still expected or estimated.
8. Type a formula next to a total (for example `=F12*2`): it works, because amounts are numbers.
9. Tap "Export now" again: a second spreadsheet is made. The screen links to the new one; the first is still in your Drive.

## Scenario 2: Keep it up to date (US3)

1. Turn on "Keep it up to date". The screen says it's refreshed every night.
2. Add a tab of your own in the spreadsheet, with a formula that points at a month's total. Duplicate one of Homi's month tabs. Type something into Homi's About tab.
3. In Homi, add a refund to an expense from two months ago, and a new expense today.
4. Locally run `npm run google:next-night`, then the job (with real Google, use the fixed test address and look the next morning, after 03:45 house time). Reload the spreadsheet. The same link now shows the refund in that month, today's expense, and the time in About. Your own tab and the duplicate are still there, the formula still works, and what you typed in About is replaced.
5. As adult 2, connect another Google account and turn on "Keep it up to date": adult 2 has a separate spreadsheet. Adult 1's export screen doesn't show adult 2's.
6. As adult 1, tap "Export now" again: the new spreadsheet is the one kept up to date, and the first one stays as it was.
7. Turn "Keep it up to date" off as adult 1. Run the job again: adult 1's spreadsheet doesn't change.

## Scenario 3: When it can't be updated (US4)

Quickest locally: the fake Google's page (http://127.0.0.1:3010) can trash a spreadsheet, withdraw Homi's access and answer "busy". With real Google, each "run the job" is a night on the fixed test address.

1. Turn "Keep it up to date" back on, then move the spreadsheet to the trash in Google Drive. Run the job.
2. You get "Your Homi spreadsheet couldn't be updated" in the bell (and on the phone, if notifications are on). It opens the export screen, which explains and offers "Export now". "Keep it up to date" is off.
3. Export again and turn on "Keep it up to date". In your Google account's security settings (Third-party connections), remove Homi Drive's access. Run the job: the same notification. The screen now offers "Connect Google Drive".
4. In Profile → Notifications, "Google Sheets export" is listed and can be turned off.
5. Locally only, with the fake Google set to answer "busy": run `npm run google:next-night` and then the job, three times. There's no notification on the first two, a notification on the third, and "Keep it up to date" is still on.

## Scenario 4: Deleting the house, leaving, isolation (US5, US6)

1. As an admin, open House settings → Delete house. Before the typed confirmation, "Export the money to Google Sheets first" opens the export screen. Come back without deleting.
2. As House B, open `/money/export`: it shows House B's own screen, with nothing of House A's (no account, no link). Open adult 1's spreadsheet link in a browser signed in to another Google account: Google says you need access. Homi never shares it.
3. Remove adult 2 from House A, as an admin. Run the job: adult 2's spreadsheet is no longer refreshed. Adult 2 signs in and has no house, so no export screen.
4. As adult 1, tap "Disconnect Google Drive": "Not connected", "Keep it up to date" off, and your spreadsheets stay in Drive. Your Google account still lists Homi until you remove it there.
5. Production with `export` off (checked by the release-gate test, and by you after the release): no "Export to Google Sheets" in Money settings, no offer on Delete house, no "Google Sheets export" notification setting, and `/money/export` and `/google/connect` are "page not found".
6. The privacy page says what the Drive permission allows, what's exported and how to stop.

## Undo after testing

- Locally: `npm run db:reset && npm run seed`.
- On a preview: Disconnect Google Drive as each adult. Then delete the test spreadsheets from your Drive.
