# Documents and renewals release notes (T024)

The last check before documents and renewals go live, and then the `documents` release switch.

## Change log

- 2026-12-22: First version (task T024). Speed not measured yet (see "Speed and storage").
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What's new

- **Documents** in the menu, after Events: the house's passports, ID cards, licences, insurance policies, warranties and contracts, each with its expiry date, whose it is (a member, a car, the house) and notes.
- **A file per document:** a PDF or a photo, up to 3 MB, opened only by the house's adults through Homi, never by a lasting link. ID documents (passports, ID cards, driving licences) never hold a file, on purpose.
- **Renewal tasks:** a set number of days before a document expires (30 by default), Homi puts "Renew: …" in the open pool, due on the expiry date, and tells every adult with "I'll take it", "Remind me tomorrow" and "in a week". There's never a second task for the same expiry.
- **Renewed until?** Marking a renewal done asks for the new date, so next year's renewal comes by itself. Skipped, the document waits for it. A document linked to a yearly bill doesn't ask about the cost.
- **Today** has a "Renewals" section, after "Coming up": expired first, then the nearest.
- **"Renewals"** in personal notification settings.
- Only the house's adults see any of it; kids and other houses see nothing.
- **Erasing an account** also removes that person's documents and their files (runbook, "Account erasure").

## What you turn on

- **`documents`** in production, with the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod`. While it's off, nothing above exists in production: no menu item, no pages or files, no renewals on Today or bills, no "Renewals" setting.
- **`tasks`** and **`notifications`** are already on. Documents needs `tasks` (renewals are tasks); without `notifications`, renewals still appear in Tasks and on Today, but no one is told.

## Good to know

- **Files aren't in the nightly backup**, as photos aren't (decision #57, plan item 5). The documents themselves (names, dates, notes) are. Keep your own copy of an important policy PDF.
- **Storage:** files share the free plan's 1 GB with photos. At most 3 MB a document, so a household's tens of documents use little of it.

## Speed and storage (SC-004, research R7)

**Not measured yet.** `npm run measure:speed` needs `MEASURE_BASE_URL`, `MEASURE_USER_PASSWORD` and `VERCEL_AUTOMATION_BYPASS_SECRET` in `.env.local`, and they aren't set. Since T023 the script opens Documents and a seeded document. Either add them and ask Claude to run it on this pull request's preview, or judge the speed by using it on the preview, as for spec 009. Anything slow goes in section 3.

**Storage at release:** the `documents` bucket is new and production has no documents yet, so it uses nothing. After a month, Supabase → Storage → `documents` shows the house's usage.

## 1. Checked by Claude (2026-12-22)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-007 (automated part) | `npm run check:ac` on `main` (76efb5e) | **Pass.** 55 of 55 criteria named in automated tests. Earlier specs still pass. |
| One renewal task per expiry | SC-001 | `tests/integration/documents-renewals.test.ts` and `supabase/tests/tasks-renewals.test.sql` (CI on #150) | **Pass.** |
| Snoozes | SC-008 | `tests/integration/snoozes.test.ts` and `renewal-notifications.test.ts` (CI on #150) | **Pass.** |
| Isolation and roles | SC-006 | `tests/integration/isolation.test.ts`, `documents-access.test.ts` (every documents function as an outsider, a removed member and a login with no house), and the file tests | **Pass** (CI on #150). |
| Production with the switch off | US8, AC-8.6 | `tests/e2e/production/documents.spec.ts` | **Pass** (CI on #150). |
| CI on `main` | Every automated test | GitHub Actions on 76efb5e | Every job passed but one test, "010 AC-7.4", which failed before 09:00 Israel time: it used a renewal due in 2 days, which the open pool only counts from 09:00 (48 hours to 09:00 on its date). Fixed in this pull request by using tomorrow; the app was right. |

SC-002, SC-003 (how fast a person adds a document or finds who handles it) and SC-005 (no document lapses in the first year) are judged by using the app; there's nothing to automate.

## 2. Checked by the product owner

On the preview link: [quickstart.md](quickstart.md), scenarios 1–5, in Hebrew and English, at phone size and on a laptop window. Write down anything that looks or feels off in section 3.

After merging: turn on `documents` in production and open Documents there.

New in [pre-production checks](../../docs/pre-production-checks.md), for your next round on a real phone: attaching a photo from the camera roll, and opening a document's PDF from the installed app.

- Date and result: **2026-12-26, closed by the product owner:** the switch is on in production, and in the owner's testing there "everything seems to be working". This is an overall result: the scenarios weren't recorded one by one.

## 3. Follow-ups

*(None yet.)*
