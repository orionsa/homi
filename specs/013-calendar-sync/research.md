# Research: Google Calendar sync

Decisions for [plan.md](plan.md), each with its reason and what else was considered. Checked on 2026-12-26. Google's help pages couldn't be opened from the planning session, so each fact says where it comes from (sources at the end):
- **[API]** Google's machine-readable description of the Calendar API, read directly;
- **[search]** a web search's summary of Google's page, not the page itself;
- **[reported]** other developers' accounts only. Each of these is on R14's list to check with real Google.

## R1. Is the permission "sensitive"? No

**Result (2026-12-26):** the product owner looked at the Homi project's "Data access" screen, and the permission is listed as **non-sensitive**. No review and no warning. What follows is how the question stood before that.

- **The permission:** `https://www.googleapis.com/auth/calendar.app.created`, "Make secondary Google calendars, and see, create, change, and delete events on them" **[API]**. With `openid` and `email` for the account's address, it's everything Homi asks for (AC-6.4).
- **It's enough for every call in R5**, removing the calendar included: the API description lists it for `calendars.insert`, `get` and `delete`, and `events.insert`, `update` and `delete` **[API]**. It isn't accepted for listing the person's calendars or for free/busy times, which fits "Homi can't see their other calendars".
- **Its category:** Google's pages describe the permission but don't label it. Google Cloud's "Data access" screen does, by the group it lists it under **[search]**. One developer reports seeing it under "Your non-sensitive scopes" **[reported]**. That's likely, not proof.
- **Decision:** the owner looks at that screen **before any task is built** (plan, "Owner actions"):

  | It's listed under | What follows |
  | --- | --- |
  | **Non-sensitive** | No review and no warning, as for the export. This plan goes ahead as written. |
  | **Sensitive** | Don't save it; tell Claude. People would see Google's "unverified app" warning before connecting, and at most 100 new users could ever connect, until Google reviews Homi, typically up to 10 days **[search]**. The owner then chooses: ask for the review first; go ahead with the warning for a few houses who know Homi; or stop. The design below stays the same in all three. |
  | **Restricted** | Stop. It would need a yearly security assessment. |

- **Alternatives:**
  - **`calendar.events` or `calendar`**: they reach the person's other calendars, against AC-6.4.
  - **A calendar feed link (ICS)**: no Google permission, but Google decides when to reload it, so a change can't arrive within a minute; and it's out of scope.

## R2. Connecting: the same client, a separate permission

- **Decision:** the export's Google client ("Homi Drive"), its three settings, its return addresses and its round trip (spec 011, R2–R3) are used again. Nothing new is added to Vercel.
  - `/google/connect?for=calendar` asks for `calendar.app.created openid email` only. Without `for`, it's the export, as today.
  - The signed `state` also says what it's for, so the one callback knows which connection to save and which screen to return to.
  - `include_granted_scopes` isn't sent, so Homi doesn't ask for the two permissions to be combined. Each connection keeps its own refresh token, and disconnecting one doesn't touch the other (AC-6.5).
  - If the person unticks the calendar permission on Google's screen, nothing is saved (AC-1.3).
- **Homi never asks Google to revoke**, as with the export: Google ends every permission of the whole project, the nightly backup's included (decision #98; **[search]**). Homi forgets its token instead.
- **Connecting again while connected:** with the same Google account, the new token replaces the old one and the calendar stays. With another account, the old connection ends, its calendar is removed (R9) and a new one starts. Two connects at the same moment wait for each other (a lock per member), so there's one connection and one calendar.
- **Alternatives:**
  - **A second client, "Homi Calendar"**: three more return addresses and two more secrets, with no gain: revoking works per project, not per client.
  - **One connection for both features**: disconnecting one would end the other.

## R3. How Homi knows what to send: compare, don't record events

A calendar can change through many paths: a dozen task and event actions, notification buttons, the daily job that makes occurrences, series edits, undo, someone leaving. Hooking into each would sooner or later miss one.

- **Decision: compare what should be there with what was sent.**
  1. `tasks` answers, for the signed-in adult, the full list of things that belong in their calendar.
  2. `google.calendar_entries` records what was sent, with a hash of each entry's content.
  3. The difference is the work: add, update or remove.
- **What belongs there** (`tasks.listForPersonalCalendar`):
  - **Appointments** assigned to the adult that are accepted, or done after being accepted (AC-3.5). Not waiting, open, cancelled or deleted ones, and no to-dos.
  - **Events** not deleted, with the adult as a participant.
  - **From when:** those that end on or after the day the adult connected, in house time (AC-1.4), plus any that already have an entry, so one moved to a past date keeps it (edge case).
- **A cheap first question.** `tasks.personalCalendarFingerprint` works out one hash of that list inside the database. If it equals the one saved after the last complete sync, nothing changed and nothing else is read. This matters for the free plan: reading every adult's full list every few minutes would use up Supabase's monthly traffic; a hash is a few bytes.
- **The hash includes when the appointment or event was last saved.** So any save in Homi sends the entry again, which is what puts back an entry changed or deleted in Google (AC-4.2, AC-4.3).
- **What follows by itself:** several changes during an outage become one update with the latest state (AC-5.4); undo and restore need no code of their own (AC-3.9); "from now on" and rotation send exactly the occurrences that changed (AC-3.7, AC-3.8).
- **Module boundary:** `google` calls `tasks` through its index file. `tasks` doesn't know about Google.
- **Alternatives:**
  - **A queue row for each change**, written by each command: every present and future command must remember to; order and duplicates need handling.
  - **Database triggers on the tasks tables**: `google`'s work hidden in another module's schema.
  - **Google's own repeating events** for a series: rotation and "just this one" don't fit them.

## R4. When it runs: right after a change, and every 5 minutes

- **Decision:**
  - **After each change:** the tasks and events actions and the notification buttons call `syncHouseCalendarsAfterResponse(houseId)`, which works after the answer has been sent (Next.js `after`), like `sendHouseAfterResponse` (spec 008). It checks each connected adult of the house, since one change can touch two calendars. Saving never waits for Google (AC-5.3, SC-004).
  - **A job, `google-calendar-sync`, every 5 minutes:** the safety net. It finishes what was cut off or failed, sends the occurrences made by the daily job, and removes calendars (R9). SC-002 asks for 95% within 1 minute, which the first path gives, and all within 10, which this one gives.
- **Limits:** a run after a change starts no new Google call after 60 seconds, the job after 200 (its address may run for 300). What's left is taken by the next run. The job takes at most 20 adults a run, the longest-waiting first.
- **One sync at a time per adult.** A run claims the connection for 5 minutes (`claimed_until`). A run that finds it claimed leaves. After releasing its claim, a run compares the fingerprint once more and goes round again if something changed meanwhile, so no change falls between two runs.
- **Who it runs as:** the system role only finds which connections to look at. The adult's appointments and events are read as that adult, under row-level security, as the nightly copy does (`identity.listLoginsForJobs`). So someone who left, or a deleted house, reads nothing.
- **No transaction stays open while Google answers.** Right before each write, Homi looks again whether the connection is still active, so disconnecting stops a sync that's under way.
- **Alternatives:**
  - **Only a job, every minute**: five times the calls, and still up to a minute's wait for each change.
  - **Only after changes**: a failed one would wait for the next change.

## R5. Talking to Google

- **Decision:** plain `fetch` in the module's existing client (spec 011, R5), with six more calls: make, look at and delete a calendar; insert, replace and delete an entry. No package.
- **No duplicates, even when an answer is lost.** Google lets the app choose an entry's id, unique in its calendar **[API]**. Homi makes a random id and saves it **before** calling. If the answer never comes, the next try uses the same id: Google says "already exists" (409), and Homi replaces that entry instead **[search]**.
- **An update replaces the whole entry** (`events.update`) and says `status: confirmed`. So the title, time and location are Homi's again, whatever was changed in Google.
- **An entry deleted in Google:** the same update brings it back **[reported]**. If Google refuses (404 or 410) or answers that it's still cancelled, Homi makes a new entry with a new id. AC-4.3 holds either way.
- **An entry Homi removed** and later needs again gets a new id, so it never depends on that.
- **Removing one that's already gone** (404, 410) counts as done.
- **One gap stays:** a calendar's id can't be chosen. If Google makes the calendar and its answer is lost, Homi doesn't know about it, and the next try makes a second one. The first stays empty. So making a calendar is repeated within a run only when Google says it did nothing (429, 503). After any other failure to make it, the next try waits an hour, so a slow Google can't pile up empty calendars, and disconnecting then says that a "Homi" calendar may have to be deleted by hand.
- **Limits:** 600 requests a minute per person, 10,000 per project **[search]**. Homi sends one at a time per adult, a few a second. A first sync of 100 entries should take well under a minute; a weekly appointment is about 9 entries, a daily one 60.
- **Alternatives:**
  - **`events.patch`**: keeps what the person added to an entry, but also leaves things Homi didn't put there.
  - **Batch requests**: a second format to write and test, for a few dozen calls.

## R6. What an entry holds

The exact fields are in [contracts/calendar-entry.md](contracts/calendar-entry.md).

- **The link** is the only text in the entry's description: that's what every calendar app shows and makes tappable. Google's own "source" field is visible only to its creator and not in every app.
- **Times:** timed entries carry the house's time zone. No end time means 1 hour (AC-2.3); an event with a start and no end gets the same.
- **All-day entries** end on the day after the last one, because Google's end date isn't included.
- **Busy or free** (the spec doesn't say): timed entries show as busy and all-day ones as free, as Google does for entries made by hand. A week's vacation then doesn't block the week.
- **Nobody is invited or emailed**, and there are no reminders (AC-2.5).

## R7. When it stops working

| Google's answer | Meaning | What Homi does |
| --- | --- | --- |
| `invalid_grant` when asking for access, a 401 with fresh access, or a 403 that says the permission is missing | Access is gone | End the connection (`access_lost`), empty the token, notify once |
| 404 for an entry, and then 404 or 410 when looking at the calendar itself | The calendar was deleted | End the connection (`calendar_gone`), empty the token, notify once |
| 404 or 410 for an entry, with the calendar still there | Only the entry is gone | Make it again (R5) |
| 429, any other 403, 5xx, a timeout, no network, an unexpected answer, a fault of Homi's own | Temporary | Keep trying every 5 minutes. Notify once after 24 hours, and keep trying |

- **24 hours** count from the first failure in a row (`failing_since`); a complete sync clears it, and a later outage can notify again.
- **Starting again after a deleted calendar** goes through "Connect Google Calendar" once more (AC-5.1). One path to test, and no access is kept for a calendar that isn't there.
- **Homi notices at the next change**, as the spec says: with nothing to send, it doesn't call Google.

## R8. The notification

- **Decision:** one new type, `calendar_sync_stopped`: "Your Google Calendar stopped updating", opening `/profile/google-calendar`. It goes only to the adult whose calendar it is, without buttons.
- The same text is used for all three cases; the screen says which it is.
- **Setting:** "Google Calendar" in Profile → Notifications, while `calendar` is released (AC-5.5).
- Saved in the same transaction as the failure, once per failure. A waiting one is withdrawn when syncing works again or the adult connects again.

## R9. Disconnecting, leaving, removal, deleting the house and erasure

- **Decision: stop now, clean up after.** The connection ends in the same transaction as the action, which stops syncing at once. If a calendar was made, it's marked for removal and the token is kept only for that, for at most 24 hours. Right after the answer, Homi deletes the calendar and empties the token. If Google can't be reached, the 5-minute job retries. After 24 hours the token is emptied either way (AC-6.3).
- **Removal runs as the system role**, because someone who left can't read their old row. It uses only the connection's own token and calendar.
- **If a calendar was being made while the connection ended**, its id is still saved and it's marked for removal too.
- **Who calls it:**
  - **Leaving, being removed:** the existing `google.releaseMember`, already called by both actions.
  - **Deleting the house:** a new `google.releaseHouse`, called by the delete action before the house is deleted. After a restore, adults connect again (spec, edge cases).
  - **Erasing:** `google.eraseMember` deletes everything at once, except a connection still waiting for its calendar's removal: that one is marked, and deleted for good as soon as the removal is finished, at most 24 hours later. So the calendar isn't left behind.
- **These work while the release switch is off** too, like the export's, so nothing is left behind.
- **Alternatives:**
  - **Deleting the calendar before answering**: leaving a house would wait for Google.
  - **Leaving the entries there**: against AC-6.1.

## R10. Keeping the access secret

- **Decision:** the same as the export's (spec 011, R4): AES-256-GCM with `GOOGLE_TOKEN_KEY`, bound to its connection and member, in a table with no grants to the signed-in role, audited as `[secret]`.
- The encryption's associated data also says "calendar" instead of "drive", so one kind can't be used as the other. Tokens already stored still open.
- **`google.calendar_tokens` is a table of its own**: `drive_tokens` points at Drive connections, and changing a working secret table is a needless risk.

## R11. The screen

- **Decision:** `/profile/google-calendar`, from a card in Profile. Its states are in [contracts/routes.md](contracts/routes.md).
- While the first sync or a removal is going, it reloads its own state every 3 seconds, as the export screen does.
- Built only from `@/ui`. No new component is expected.

## R12. The release switch

- **Decision:** `calendar`, off. It needs `tasks`. With it off in production: no card, no notification setting, "page not found" for the screen and for `/google/connect?for=calendar`, and nothing is synced. Removals still finish (R9).

## R13. Cost and limits

- **Google Calendar API:** free in the standard tier, up to 1,000,000 successful requests a day, with no billing account **[search]**. An older Google page mentions charges for going *over* the limits; Homi stays far below them. Recorded as a new external service (decision #107).
- **Vercel:** about 8,600 more short job calls a month.
- **Supabase:** fingerprints are a few bytes, and an entry's row well under 1 KB.
- **Refresh tokens** lapse after 6 months without use. An adult with no change at all for 6 months would be told to connect again.

## R14. Testing

- **Decision:** the fake Google (spec 011, R13) gets calendars: the six calls, consent for the calendar permission, its page showing each calendar's entries, and controls to change or delete an entry, delete a calendar, withdraw access, answer "busy", be slow, or do the work and lose the answer.
- **SC-003 gets its own test:** long random sequences of changes (assign, accept, move, cancel, undo, restore, series edits, Google failing at random). After each, both adults' calendars must hold exactly what `listForPersonalCalendar` says, once each.
- **To check with real Google** before the sync is built on it. Build step 3 does this with a small script the owner runs on their own computer (tasks.md, T006), because a preview has no screen for trying these:
  1. an update brings back an entry deleted by hand;
  2. looking at a deleted calendar answers 404 or 410;
  3. with both features connected, disconnecting one leaves the other working.
- **Assumed, not confirmed (2026-12-26):** the product owner chose to build on and check at the end ([checks-at-the-end.md](checks-at-the-end.md)). So the sync assumes: (1) yes; (2) 404 or 410; (3) yes. What a different answer would change:
  1. Nothing: when an update doesn't bring an entry back, Homi makes a new one (R5).
  2. How Homi notices a deleted calendar (R7) would need another way.
  3. The two connections would need separate Google clients (R2).

## Sources

- **[API]** `https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest`, revision 20261216: which permission each call accepts, entry ids, `status`, `transparency`, `reminders`, `source`.
- **[search]**
  - [Unverified apps](https://support.google.com/cloud/answer/7454865): the warning and the 100-user limit.
  - [When is verification not needed](https://support.google.com/cloud/answer/13464323): under 100 people you know, no review is needed, but the warning and the limit stay.
  - [Sensitive scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) and [Submitting your app](https://support.google.com/cloud/answer/13461325).
  - [Calendar API quotas](https://developers.google.com/workspace/calendar/api/guides/quotas) and [pricing tiers](https://developers.google.com/workspace/guides/quota-pricing).
  - [Handle API errors](https://developers.google.com/calendar/api/guides/errors): 409, use update instead.
  - [Web server applications](https://developers.google.com/identity/protocols/oauth2/web-server): revoking covers the whole project.
- **[reported]**
  - [A pull request](https://github.com/Ritesh381/Scaler-extension/pull/45) whose author saw the permission under "Your non-sensitive scopes".
  - [An article](https://dev.to/daniel_pertu/google-calendar-lets-you-choose-the-event-id-so-our-sync-derives-it-from-the-row-and-a-duplicate-i4d) on restoring a deleted entry with an update.
