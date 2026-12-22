# Quickstart: checking documents and renewals by hand

The whole tour, for the release. Each task's pull request has its own "How to test".

## Before you start

- **Where:**
  - a preview link;
  - or locally: run `npm run dev` after `npm run db:reset && npm run seed` (every switch is on locally).
- **Seed:** House A has a document in every state (research R13; README, "Documents"): Admin A's "Passport" (renew soon, Adult A has it), "Home insurance" (renew soon, open pool, Adult A snoozed it), the "Family car"'s "Car insurance" (later, linked to the yearly car insurance bill, with a PDF) and "Car test" (expired), "Fridge warranty" (done, waiting for its new date, with a photo), Adult A's "Driving licence" (cancelled) and "Kid A's passport". House B has one document, "Home insurance". Dates count from the day of the seed.
- **Two browsers:** House A's first and second adult, using the test logins from your own `.env.local`. For the isolation check, a House B login.
- **Notifications:** on in both browsers (spec 008's step), so "Renewal coming up" arrives.
- **Jobs by hand:** locally, `npm run job -- documents-renewals`. On a preview the job runs hourly at minute 35; the steps that need it say so.
- **Files:** a small PDF and a photo on your laptop. Also a PDF over 3 MB and a `.docx`, to see them refused.
- **Language and size:** do the tour once in Hebrew and once in English. Use dev tools at phone size (390 px) and on a full laptop window.

## Scenario 1: adding documents (US1, US2)

1. Open Documents from the menu (after Events). The seeded documents are grouped "Renew soon", "Later", "Expired".
2. Add "Car insurance": type Insurance, a car "Mazda 3", expiring in about 5 months. Attach the small PDF and link the yearly car insurance bill. Save: it's under "Later", with the car and "in 5 months".
3. Open it: "Open" shows the PDF in a new tab. Open the bill from the document; the bill's page lists the document.
4. Add another document for a car: the field suggests "Mazda 3".
5. Try the over-3 MB PDF and the `.docx`: both refused, saying what's allowed. Then attach a photo from the camera roll: it's saved, and opens.
6. Add Kid A's ID card (type ID card, member Kid A): there's no file field, a line says why, and the notes show the hint about numbers.
7. Edit the car insurance and change its type to ID card: Homi says the file will be removed. Cancel.
8. Add a warranty expiring yesterday: it's under "Expired", and its renewal task "Warranty ends: …" is created at once (US4).

## Scenario 2: renewal tasks (US4, US9)

1. Add a document expiring in 31 days. Locally run the job: no task. Edit it to expire in 30 days and save: a task is created at once, in the open pool, due on the expiry date, "Renew: <name>". Run the job again: still one task.
2. Adult 2 gets "Renewal coming up" with three buttons; you (adult 1, who saved) don't (plan item 2).
3. As adult 2, tap "Remind me tomorrow" in the notification list. Homi says when. The next day after 09:35 (on the preview, or locally after running the job), adult 2 has it again, new and unread. Adult 1 gets nothing.
4. As adult 1, tap "I'll take it" on the task. As adult 2, snooze again: Homi says adult 1 has it, and nothing is saved.
5. Open a seeded renewal that expires in 5 days: its notification offers "Remind me tomorrow" but not "in a week".
6. In Profile → Notifications, "Renewals" is listed. Turn it off as adult 2 and create another renewal: it's in adult 2's list, but no phone notification comes.
7. In Tasks, the renewal shows "Renew:" in the language of each person (switch adult 2 to English to compare). The calendar shows it on its due date. Its for-whom is the document's member.

## Scenario 3: renewed (US5)

1. Mark a renewal task done in the app: "Renewed until?" Enter a date a year later and save. Since its document has no bill, "Did this cost anything?" follows: tap No. The document now shows the new date, the done task under past renewals, and no open task.
2. Mark the seeded "Car insurance"'s renewal done (it's linked to a bill; first edit its expiry date to 20 days from today, so its renewal task is made): after the date, no "Did this cost anything?".
3. Mark another done and tap "Skip": the document and its list row say "Renewed? Enter the new expiry date". Enter it from there.
4. Enter a date before the old one: refused.
5. On a document with an open task, change the expiry date straight in its form to next year: the task is done, by you, with no questions.
6. On a document with an open task, change the date by a few days: the task's due date moves.
7. Cancel a renewal task: the document says it was cancelled and by whom, with "Create the renewal task again". Tap it: a new task in the open pool.
8. "Done" on a renewal's reminder notification (it comes to whoever has the task, the day before its due date at 09:00, so it's easiest to check over two days, or trust its automated test, AC-5.7): it's done with no questions, and the document asks for the new date. The seeded "Fridge warranty" shows how that looks.

## Scenario 4: the list, changes and Today (US3, US6, US7)

1. Filter Documents by Kid A, then by type Passport, then clear: the right rows each time.
2. Each row shows its state in words. Turn the screen to grey (dev tools rendering, "achromatopsia"): still readable.
3. Delete a document with an open task: it leaves the list, its task is cancelled. Undo: it's back, and so is a renewal task, since it's inside its window.
4. Open Today: "Renewals" comes after "Coming up", expired first, each with who has it or "open pool". Tap one: its document opens. Finish all of them: the section is gone.
5. On a laptop window: the list and the open document side by side; on Today, Renewals in the second column.

## Scenario 5: isolation and the switch (US8)

1. Copy the address of House A's PDF (`/document-files/…`). Sign in as House B and open it: "not found". Open a House A document id: "not found".
2. Replace House A's PDF with another. The old file's address now answers "not found" for House A too.
3. Production with `documents` off (checked by the release-gate test, and by you after the release): no Documents in the menu, `/documents` and `/document-files/…` are "page not found", Today has no Renewals, a bill shows no documents, and "Renewals" isn't in personal settings.

## Undo after testing

`npm run db:reset && npm run seed` locally. On a preview, delete the documents you added.
