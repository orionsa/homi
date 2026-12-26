# Events

Events are things the household attends, such as a vacation, dinner at a parent's home or a holiday meal. Unlike tasks, they have participants instead of an owner, can span several days, and are never "done." Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-04: An event's total cost comes from tags on expenses, in phase 1, instead of linking expenses to the event in phase 2 (product owner).
- 2026-12-14: The reminder is added with notifications, not with events themselves (spec 007) (product owner).
- 2026-12-16: Event reminders go to the adult participants, from the house's default; Today shows events up to 3 days ahead (spec 008) (product owner).
- 2026-12-26: Events also go to Google Calendar in phase 2, for the adults who take part (spec 013) (product owner).

## Events vs. appointments

| | Appointment (a task) | Event |
| --- | --- | --- |
| Example | Take Noam to the dentist | Hotel vacation 3–7.12, dinner at a parent's on 12.12, holiday meal on 13.12 |
| Owner | One assignee, who has to accept | None |
| People | Assignee and "for whom" | Participants |
| Length | A time slot | A time slot, all day, or several days |
| Status | Moves through statuses to Done | No status; it just happens |

## Event fields

- Title
- Date: a time slot, all day, or a range of days
- Location
- **Participants:** house members (kids included), plus optional guests from outside the house as plain names ("Mom", "Dana's family"). Guests have no account and get no notifications.
- Note, photos and files (a hotel booking confirmation)
- Reminder: the house's default (the day before unless the house changes it), editable, sent to the participating adults; nobody when no adult participates ([notifications.md](notifications.md#reminders))
- **Linked tasks:** ordinary tasks shown inside the event ("Book the hotel", "Bring dessert"). They're assigned and confirmed like any task ([tasks.md](tasks.md)).

## On the calendar

One-time events show at their time. All-day and multi-day events show as a bar across their days. Today shows today's events, and upcoming ones from tomorrow to 3 days ahead.

In phase 2, events also appear in the Google Calendar of each adult who takes part and has connected it ([tasks.md](tasks.md#phase-2)).

## An event's cost

An event's expenses are grouped with a tag, such as "Greece 2026" ([finance.md](finance.md#tags)). The tag's page shows what the event cost, including what was paid months in advance and any refunds. Expenses aren't linked to the event itself.

## Not in phase 1

- Packing lists per event (phase 2)
- Members confirming whether they're coming (later, if needed)
- Yearly events such as birthdays and anniversaries (later, if needed)
- Sharing an event with another house (later, if needed)
