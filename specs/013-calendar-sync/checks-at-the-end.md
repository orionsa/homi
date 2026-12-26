# Checks to do at the end

On 2026-12-26 the product owner chose to test Google Calendar sync in one round, once it's all built, instead of pull request by pull request. So these are **still to do**, whatever a merged pull request's own boxes say. The `calendar` switch stays off in production until every line here is ticked. Task T015 (the release) starts from this list.

Use a preview link, or the fixed test address after a merge. For phone size, use dev tools. Connect a Google account **other than the one that holds the nightly backup**: some checks remove Homi's access to it.

## With real Google, on your computer (first: the sync is built on these answers)

- [ ] Set up real Google as in [accounts-setup.md, 9.7](../../docs/runbooks/accounts-setup.md#97-trying-real-google-on-your-own-computer-optional), and start `npm run dev`. As one adult, connect both Google Sheets and Google Calendar.
- [ ] Run `npm run google:check-calendar` and follow it. Send Claude its three answers. Until then, research R14 has them as **assumed**. (T006)

## Connecting (pull request #171, T001–T006)

- [ ] Profile has a "Google Calendar" card for an adult. At phone size and laptop width, its screen says what will appear, where, that Homi can't see your other calendars, and that changes are made in Homi.
- [ ] Switch to English and back: every word on the card and the screen follows.
- [ ] "Connect Google Calendar", then cancel on Google's screen: "Not connected", and nothing was saved.
- [ ] Connect again. Google asks only about calendars Homi makes, and your address. Allow: your account shows.
- [ ] As the house's other adult, open the same screen: "Not connected".
- [ ] Money → Settings → "Export to Google Sheets" still works: connect it if needed, and "Export now".
- [ ] On your computer: `npm run db:reset`, then `npm run test:db` passes. (This resets your local database.)
- [ ] `npm run fake:google`, then open the address it prints: there's a "Calendars" part. Stop it with Ctrl+C.
- [ ] In accounts-setup.md, part 9, the calendar lines match what you did in Google Cloud on 2026-12-26.

## The first sync (T007)

- [ ] As an adult who isn't connected yet, connect with an accepted appointment next week, one from last week, and an event under way. In Google Calendar there's one "Homi" calendar, with next week's appointment and the event, and without last week's.
- [ ] [quickstart.md](quickstart.md), scenario 2, steps 1–3: an entry has the title, times, place and a link, and no note, names, guests or reminder; one without an end lasts 1 hour, and still has no end in Homi; all-day events cover exactly their days.

## Following Homi (T008)

Connect the house's other adult too. Each change arrives within a minute.

- [ ] [quickstart.md](quickstart.md), scenario 3, steps 1–3: an appointment arrives once it's accepted, the same entry changes when it's moved or renamed, and it leaves when it's reassigned.
- [ ] Scenario 3, steps 4–5: a done one stays; a cancelled one and one made a to-do leave; one deleted and undone is there once.
- [ ] Scenario 3, step 6: with rotation, each adult has only their own turns, and "just this one" and "from now on" change exactly those.
- [ ] Scenario 3, step 7: an event appears for a participant, and leaves when they're taken off.
- [ ] Scenario 4, steps 1–2: what you change or delete in Google changes nothing in Homi, and Homi's next change puts it back. Your own entry stays as it is.

## The screen (T009)

- [ ] The screen shows your account, when it was last updated, and that it worked. Change an appointment and reload after a minute: the time is newer. In Hebrew and English, at phone size and laptop width.
- [ ] Open an entry's link from Google Calendar: it opens in Homi. As House B, the same link says "not found".
- [ ] On your computer, with the fake Google ([quickstart.md](quickstart.md), scenario 5, step 4): set it to "busy" and change an appointment twice. Saving is as quick as ever, and the screen says it isn't getting through. Set it back and run `npm run job -- google-calendar-sync`: the fake's page shows the latest state, once.

## When it stops (T010)

With real Google, and **not the account that holds the nightly backup** ([quickstart.md](quickstart.md), scenario 5, steps 1–3). In Hebrew and English.

- [ ] Delete the "Homi" calendar in Google Calendar, then change an appointment in Homi. You get one notification, "Your Google Calendar stopped updating". It opens the screen, which says why and offers "Start again". Starting again makes one new, filled "Homi" calendar.
- [ ] Remove Homi's access in your Google account, then change an appointment. You get one notification, and the screen offers "Connect Google Calendar".
- [ ] In Profile → Notifications, turn "Google Calendar" off: the box stays off after a reload.

## Stopping (T011)

With real Google, in Hebrew and English.

- [ ] With Google Sheets connected too, disconnect Google Calendar. It asks first, and says the calendar will be removed with anything you added to it. The "Homi" calendar is gone from Google, and "Export now" still works.
- [ ] Connect again: one new "Homi" calendar, filled.

If you have a second Google account: connect with it. The first account's "Homi" calendar is gone, and the second has one.

## Leaving and deleting the house (T012)

With real Google.

- [ ] Connect as adult 2, then remove adult 2 as an admin: their "Homi" calendar is gone, and adult 1's still follows Homi.
- [ ] Put adult 2 back with an invite: their Google Calendar screen says "Not connected".
- [ ] In a spare house, connect and delete the house: the calendar is gone. Restore the house: the screen says "Not connected".

## Privacy (T013)

- [ ] On the preview link, the privacy page says in Hebrew and English, in plain words: Homi can use only the "Homi" calendar, what goes into it, and how to stop.
- [ ] Read "What google does for Calendar sync" in the [account-erasure runbook](../../docs/runbooks/account-erasure.md).

## Who can reach it (T014)

- [ ] On the preview link, as House B, open `/profile/google-calendar`: House B's own state, with nothing of House A's.
- [ ] On your computer, `npm run test:e2e -- --project=production-mode` passes.

On a real phone: the two Google Calendar checks in [pre-production-checks.md](../../docs/pre-production-checks.md).
