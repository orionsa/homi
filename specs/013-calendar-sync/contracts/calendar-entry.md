# Contract: an entry in the "Homi" calendar

## The calendar

Named "Homi" in both languages, in the house's time zone, with no description. Made once, at the first sync. Homi never changes its name, colour or sharing afterwards.

## The entry

Homi sends exactly these fields (AC-2.1). An update replaces the whole entry.

| Google's field | Value |
| --- | --- |
| `id` | Homi's random id (research R5) |
| `status` | `confirmed` |
| `summary` | the title, as in Homi |
| `location` | the location; left out when there is none |
| `description` | only the link: `<Homi's address>/tasks/<id>` or `<Homi's address>/events/<id>` |
| `start`, `end` | see below |
| `transparency` | `opaque` (busy) for timed entries, `transparent` (free) for all-day ones |
| `reminders` | `useDefault: false`, with none of its own (AC-2.5) |

Every write is sent with `sendUpdates=none`. No guests, notes, comments, photos or names are ever sent.

## Times

| In Homi | In Google |
| --- | --- |
| Appointment or event with a start and an end | the same two moments, with the house's time zone |
| Appointment or event with a start only | ends 1 hour later (AC-2.3); Homi's own stays without an end |
| All-day event on 3 August | `start.date` 3 August, `end.date` 4 August (Google's end isn't included) |
| Event from 3 to 9 August | `start.date` 3 August, `end.date` 10 August |

## When it's sent again

When anything in the table above would change, or the appointment or event was saved in Homi since (research R3). The link's address isn't part of that comparison: previews share a database but not an address, and would otherwise keep overwriting each other.
