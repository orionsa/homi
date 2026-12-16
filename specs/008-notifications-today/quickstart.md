# Quickstart: validating notifications and Today

How to check the finished feature by hand. Each task's pull request has its own "How to test"; this is the whole tour, for the release.

## Before you start

- **Where:** a preview link, or `npm run dev` locally after `npm run db:reset && npm run seed`, where every switch is on.
- **Push keys:** the preview needs the push key settings in Vercel's Preview environment (plan, "Owner actions"). Locally, run `npm run vapid-keys` once and put the printed values in `.env.local`.
- **Two browsers:**
  - House A's first and second adult, using the test logins from your own `.env.local`;
  - Chrome on a computer, or Chrome and Edge, both allowing notifications;
  - a third login in House B, for the isolation check.
- **Language:** run once in Hebrew and once in English.
- **On real phones** (iPhone with the app on the home screen, and Android): Scenarios 1, 3 and 5 again, for docs/pre-production-checks.md.

## Scenario 1: turning on notifications (US1)

1. As adult 2, go to `/setup/notifications`. You see the iPhone and Android instructions. Tap "Allow notifications" and allow it in the browser: a "Notifications are on" notification arrives.
2. Profile → Notifications: "This device: on", 1 device. "Send a test": it arrives. Turn this device off, then on again.
3. In a fresh browser profile, block notifications for the site, open the step: it says they're blocked and how to allow them.
4. As a member who skipped the step: Today's setup checklist shows "Install and notifications".

## Scenario 2: the list (US2)

1. As adult 1:
   - assign a task to adult 2;
   - comment on a task adult 2 created;
   - tap "I'm going shopping".
2. As adult 2: the bell shows 3. Open it: three rows, newest first, unread.
3. Tap the task row: the task opens, the row is read, the bell shows 2. "Mark all as read": no number.
4. As adult 1, tap "Not going after all". In adult 2's list the shopping row is still there and opens the list, without "Open list" as a button.

## Scenario 3: who gets what, and the buttons (US3)

1. **Asked:** adult 1 assigns "Take Noam to the dentist" to adult 2. Adult 2's notification has Accept and Decline. Tap Accept on the notification without opening Homi: a short "Accepted" follows. Adult 1 gets "<adult 2> accepted: Take Noam to the dentist".
2. **Declined:** assign another; adult 2 taps Decline on the notification. Adult 1 gets "declined" (no reason).
3. **Too late:** assign a third, and before adult 2 answers, adult 1 reassigns it to themself. Adult 2 taps Accept on the old notification: "This task was given to someone else", and nothing changed.
4. **Not yourself:** adult 1 assigns a task to themself and comments on it: adult 1 gets nothing.
5. **Open pool:** add an open to-do due tomorrow. Within the hour (or run `npm run job -- tasks-unassigned-soon` locally): both adults get "Nobody has taken" with "I'll take it". Run the job again: nothing new.
6. **Bills:** with a fixed bill whose payment date is today, run `npm run job -- finance-bills-waiting` after 09:00: both adults get "Bill waiting" with "Paid". Tap Paid: it's confirmed in money.
7. **Language:** switch adult 2 to English and open the list: the rows are in English.

## Scenario 4: reminders (US4)

1. As adult 2, add an appointment starting in 3 minutes, assigned to yourself, reminder "At the time". It arrives within 5 minutes (SC-002).
2. Add a to-do due tomorrow: the reminder field starts at "1 day before".
3. House settings → Notification defaults: set tasks to "2 days before". A new task starts there; an existing one keeps its own.
4. Add an event the day after tomorrow with adult 1 and a kid as participants. Move its date: its reminder follows the new date.

## Scenario 5: types and quiet hours (US5)

1. As adult 2, turn off "Going shopping". Adult 1 goes shopping: no phone notification, but it's in the list.
2. Add a quiet period covering the next 10 minutes. Adult 1 assigns a task: it's in the list at once; the phone notification arrives when the period ends.
3. During a quiet period, adult 1 causes four notifications: when it ends, one "4 new notifications in Homi" arrives.
4. During a quiet period, adult 1 assigns a task and then takes it back: when it ends, nothing is pushed for it.

## Scenario 6: removal, sign-out, isolation (US6, US7)

1. Sign out adult 2 on one browser, cause a notification: that browser gets nothing; the other device still does.
2. As admin, remove adult 2 (on a throwaway login): a notification that would have reached them doesn't.
3. As House B's adult: nothing of House A in the list or the bell.

## Scenario 7: Today (US8)

1. With House A's seeded data, open Today as adult 2: waiting, today's items, the open pool due soon, coming up, shopping lists with counts, bills, in that order.
2. Accept the waiting task from Today: it leaves the section.
3. Resize to 1280 px: two columns.
4. As a member of an empty house: "Nothing needs you today".

## Scenario 8: production with the switch off

On production, before turning on `notifications`:
- no bell, no Notifications in the profile, no reminder fields, no install step;
- no notifications are sent;
- `/notifications` is "page not found".
