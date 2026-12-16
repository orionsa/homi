# Notifications

Notifications arrive on the phone after the app is installed to the home screen. Every notification is also kept in an in-app notification list, so nothing is lost if the phone missed it. This document is the single list of what notifies whom; domain documents link here.

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-07: Fixed recurring bills also wait for an adult to confirm them with "Paid" (spec 003) (product owner).
- 2026-12-16: No notification is urgent: during quiet hours every notification waits; the house's notification defaults are the default reminder times (spec 008) (product owner).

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
| Recurring bill waiting: "Paid" for a fixed bill, the real amount for a variable one | All adults *(default assumed; confirm or change)* | Paid, or enter amount | [Finance](finance.md#recurring-expenses) |
| Document about to expire | Via its renewal task | Open | [Documents](documents.md#turning-into-a-task) |
| Weekly digest (Sunday morning) | Everyone | Open Today | This document |

People never get a notification about their own action (assigning yourself, your own comment).

## Preferences and quiet hours

- Each person can turn any notification type on or off.
- Quiet hours (for example nights, or Shabbat) delay notifications until the quiet hours end. No type is exempt, and nothing is dropped.
- **House defaults:** the house sets the default reminder for new tasks (1 day before) and new events (the day before); each task or event can change its own.

## Weekly digest

Sums up the week: tasks coming up, tasks waiting on you, open-pool tasks, and the month's spending against budget.

## Installing the app

On iPhone, notifications only work after the app is added to the home screen. Onboarding includes this step ([houses-and-members.md](houses-and-members.md#onboarding)); until it's done, the setup checklist on Today keeps reminding.
