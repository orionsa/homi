# Quickstart: checking Google Calendar sync by hand

The whole tour, for the release. Each task's pull request has its own "How to test".

## Before you start

- **Where:** a preview link with real Google, or locally with the fake one: `npm run db:reset && npm run seed`, then `npm run fake:google` and `npm run dev`, each in its own terminal. The fake's page (http://127.0.0.1:3010) shows each calendar's entries.
- **Two browsers:** House A's two adults, and a House B login for scenario 6.
- **Google accounts:** two, or one for both adults. **Not the one that holds the nightly backup:** scenario 5 removes Homi's access, which stops the backup too.
- **The job:** locally, `npm run job -- google-calendar-sync`. On the test project it calls the fixed test address, so it runs the code merged into `main`, not an open pull request's.
- **What needs a real phone:** nothing. Google Calendar on a laptop shows everything here.

## Scenario 1: Connect (US1)

1. As adult 1, with an accepted appointment next week, one from last week and an event under way: Profile → "Google Calendar". It says what will appear, where, that Homi can't see other calendars, and that changes are made in Homi.
2. Connect, then cancel on Google's screen: "Not connected".
3. Connect and allow. Google asks only about calendars Homi makes, and your address. Back in Homi: your account, then "last updated".
4. In Google Calendar there's one "Homi" calendar, with next week's appointment and the event, and without last week's.

## Scenario 2: What an entry looks like (US2)

1. Open an appointment with an end and a location: the same title, times and place, and a link. No note, names, guests or reminder.
2. One with no end time lasts 1 hour. In Homi it still has no end.
3. An all-day event and one of several days cover exactly their days.
4. The link opens it in Homi. As House B, the same link says "not found".

## Scenario 3: It follows Homi (US3)

Connect adult 2 as well. Each change should arrive within a minute.

1. As adult 1, assign an appointment to adult 2: nothing in adult 2's Google Calendar. Adult 2 accepts: it's there.
2. Move it and rename it: the same entry changes.
3. Reassign it to adult 1: it leaves adult 2's calendar. Accept as adult 1: it's in theirs.
4. Mark one done: it stays. Cancel another, and turn a third into a to-do: both leave.
5. Delete one and tap Undo: it's there once.
6. Make a weekly appointment with rotation: each adult has only their own turns, about 60 days ahead. Change one "just this one" and the rest "from now on".
7. Add adult 2 to an event, then take them off: it appears, then leaves.

## Scenario 4: Homi stays in charge (US4)

1. In Google, move one entry, delete another, and add your own to the "Homi" calendar. Nothing changes in Homi.
2. Save a change to both appointments in Homi: the first is back at Homi's time, the second is back. Your own entry is untouched.

## Scenario 5: When it stops (US5)

1. Delete the "Homi" calendar in Google, then change an appointment in Homi. "Your Google Calendar stopped updating" arrives and opens the screen, which offers to start again. Do: a new "Homi" calendar, filled.
2. In your Google account, remove Homi's access, then change an appointment: the same notification, and "Connect Google Calendar".
3. Profile → Notifications lists "Google Calendar", and it can be turned off.
4. Locally, set the fake to "busy" and change an appointment twice: saving is as quick as ever, and the screen says it isn't getting through. Set it back and run the job: the latest state, once.

## Scenario 6: Stopping and privacy (US6)

1. With Google Sheets connected too, disconnect Google Calendar. The question says the calendar will be removed. It's gone from Google, and "Export now" still works.
2. Connect again. Remove adult 2 from the house: their "Homi" calendar is gone.
3. In a spare house, connect and delete the house: the calendar is gone.
4. As House B, the screen shows only House B's own.
5. The privacy page says what Homi can use, what's sent and how to stop.
6. After the release, with `calendar` off in production: no card in Profile, no notification setting, and `/profile/google-calendar` is "page not found".

## Undo after testing

- Locally: `npm run db:reset && npm run seed`.
- On a preview: disconnect as each adult, which removes the calendars.
