# Notifications

Notifications arrive on the phone after the app is installed to the home screen. Every notification is also kept in an in-app notification list, so nothing is lost if the phone missed it. This document is the single list of what notifies whom; domain documents link here.

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-07: Fixed recurring bills also wait for an adult to confirm them with "Paid" (spec 003) (product owner).
- 2026-12-16: No notification is urgent: during quiet hours every notification waits; the house's notification defaults are the default reminder times (spec 008) (product owner).
- 2026-12-16: Reminder choices, quiet periods, more than 3 arriving as one, a type turned off still in the list, 90 days in the list, 09:00 for things without a time, buttons acting as in the app (spec 008, accepted with the spec; plan).
- 2026-12-18: Budget alerts: once per category, threshold and month; only 100% when a change jumps past both; also to the adult who caused it; only for the current month (spec 009, accepted with the spec; plan).
- 2026-12-19: The bell and the list update live while Homi is open, without reloading (product owner, from the first test round of spec 009).
- 2026-12-22: The weekly digest moves to phase 3, after some real use ([overview](00-overview.md#phases)) (product owner).
- 2026-12-22: "Your Homi spreadsheet couldn't be updated", to the adult whose Google Sheets copy failed; its setting is "Google Sheets export" (spec 011, accepted with the spec; plan).
- 2026-12-26: "Your Google Calendar stopped updating", to the adult whose calendar it is; its setting is "Google Calendar" (spec 013, accepted with the spec; plan).
- 2026-12-19: "Renewal coming up" to every adult when a renewal task appears, with "Remind me tomorrow" and "Remind me in a week" (spec 010) (product owner); the details accepted with the spec and plan.

## Catalog

| Event | Who gets it | Action from the notification | Domain |
| --- | --- | --- | --- |
| You were assigned a task | The assignee | Accept or decline | [Tasks](tasks.md#statuses) |
| Your task was accepted or declined | Whoever assigned it | Open | [Tasks](tasks.md#statuses) |
| Task reminder (default 1 day before) | The assignee | Open, mark done | [Tasks](tasks.md#task-fields) |
| Task due within 2 days with no assignee | All adults | "I'll take it" | [Tasks](tasks.md#open-pool) |
| New comment on a task | Assignee and creator | Open | [Tasks](tasks.md#task-fields) |
| Event reminder (default the day before) | Participating adults | Open | [Events](events.md#event-fields) |
| "I'm going shopping" | All other adults | Open list | [Shopping](shopping.md#the-cycle-of-a-recurring-list) |
| Budget at 80% or 100% | All adults | Open dashboard | [Finance](finance.md#budgets) |
| Recurring bill waiting: "Paid" for a fixed bill, the real amount for a variable one | All adults, from 09:00 on the payment date | Paid, or enter amount | [Finance](finance.md#recurring-expenses) |
| Renewal coming up (a document's renewal task appears) | All adults | I'll take it, Remind me tomorrow, Remind me in a week | [Documents](documents.md#turning-into-a-task) |
| Your Google Sheets copy couldn't be updated (deleted, access removed, or 3 nights in a row) | The adult whose copy it is | Open the export screen | [Finance](finance.md#export-to-google-sheets) |
| Your Google Calendar stopped updating (the "Homi" calendar deleted, access removed, or 24 hours without success) | The adult whose calendar it is | Open the Google Calendar screen | [Tasks](tasks.md#phase-2) |
| Weekly digest (Sunday morning; phase 3) | Everyone | Open Today | This document |

People never get a notification about their own action (assigning yourself, your own comment). A budget alert is the exception: it's about the house's budget, so the adult whose expense crossed the line gets it too. Each budget alert goes once per category, threshold and month, even if spending drops back and crosses again; a change that jumps past both 80% and 100% sends only the 100% one; and changes to past months never alert. For a repeating task, each person is asked once, the first time. The open-pool alert goes once per task, from 09:00 on the day it's first due within 2 days.

A button on a notification does exactly what the same button does in the app. If it no longer applies (someone else took the task), nothing changes and Homi says what happened. Declining from a notification has no reason, and "Done" from a reminder doesn't ask "Did this cost anything?"; both are available in the app.

## Renewals

"Renewal coming up" goes once to every adult when a document's renewal task appears in the open pool; after that the task's own notifications apply (reminder, the 2-day open-pool alert). "Remind me tomorrow" and "Remind me in a week" bring the same notification back to that person only, at 09:00 house time, new and unread; they can snooze again each time. A newer snooze replaces their earlier one. It doesn't come back once someone has the task, it's done or cancelled, or the document was deleted. A snooze button isn't offered when it would come back on or after the expiry date. Its setting is "Renewals".

## Preferences and quiet hours

- Each person can turn any notification type on or off. A type turned off sends nothing to the phone, but still appears in the notification list.
- Quiet hours (for example nights, or Shabbat) delay notifications until the quiet hours end. No type is exempt, and nothing is dropped. Each person sets one or more weekly quiet periods: "every day" from a time to a time (which may cross midnight), or from a day and time to a day and time ("Friday 17:00 to Saturday 20:00").
- When quiet hours end, more than 3 waiting notifications arrive as one ("4 new notifications in Homi"). A notification that stopped applying in the meantime (the task was taken, the bill paid) isn't sent; it stays in the list.
- **House defaults:** the house sets the default reminder for new tasks (1 day before) and new events (the day before); each task or event can change its own.

## Reminders

Tasks with a date and events have a reminder: none, at the time, 1 hour before (appointments and timed events), 1 day before (the day before), 2 days before, or 1 week before. Something without a time (a to-do's due date, an all-day or multi-day event) is reminded at 09:00. A task's reminder goes to its assignee (none while it's open); an event's goes to its adult participants. Moving the date moves the reminder.

## The notification list

Every notification is kept in the list behind the bell, with the number not yet read, for 90 days. Tapping one opens what it's about and marks it read; "Mark all as read" clears the number.

**Live:** while Homi is open, a new notification shows in the bell's number and the list at once, without reloading; reading one on one device clears it on the others.

## Weekly digest

Phase 3: not built yet ([overview](00-overview.md#phases)). Sums up the week: tasks coming up, tasks waiting on you, open-pool tasks, and the month's spending against budget.

## Installing the app

On iPhone, notifications only work after the app is added to the home screen. Onboarding includes this step ([houses-and-members.md](houses-and-members.md#onboarding)); until it's done, the setup checklist on Today keeps reminding.
