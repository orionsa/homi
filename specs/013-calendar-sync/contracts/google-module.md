# Contract: what the modules offer

Names may be adjusted while building; the task's block is then updated.

## `@/modules/google` (new)

| Function | Runs as | What |
| --- | --- | --- |
| `connectCalendar(tx, grant, tokenKey)` | the adult | saves the connection and its encrypted token; see research R2 for connecting again |
| `disconnectCalendar(tx)` | the adult | ends it, with the calendar's removal pending |
| `getCalendarScreen(tx)` | the adult | the screen's state ([routes.md](routes.md)); never the token |
| `syncCalendars(db, options)` | finds as the system, reads as each adult | syncs the calendars that differ, for one house or for all |
| `removeCalendars(db, options)` | the system | finishes pending removals |
| `releaseMember(tx, memberId)` (changed) | the member or an admin | also ends the calendar connection |
| `releaseHouse(tx)` | an admin | ends all of the house's calendar connections |
| `eraseMember(tx, memberId)` (changed) | the system | also the calendar's rows (research R9) |

`consentAddress` and `signState` take what the connection is for: `drive` or `calendar`. `GoogleGrant.filesAllowed` becomes `allowed`: whether that permission was given.

## Rules (pure, unit-tested)

| Rule | What |
| --- | --- |
| `calendar-entry.ts` | a thing from tasks → Google's fields and its hash ([calendar-entry.md](calendar-entry.md)) |
| `calendar-diff.ts` | what should be there and what was sent → add, update, remove |
| `calendar-failure.ts` | a failure → end, retry, tell (research R7) |

## `GoogleClient` (six more calls)

| Call | Answers |
| --- | --- |
| `createCalendar(token, timeZone)` | the calendar's id |
| `calendarExists(token, calendarId)` | yes or no |
| `deleteCalendar(token, calendarId)` | done; already gone counts as done |
| `insertEntry(token, calendarId, entry)` | `done` or `already_exists` |
| `replaceEntry(token, calendarId, entry)` | `done` or `missing` (404, 410, or still cancelled) |
| `deleteEntry(token, calendarId, entryId)` | `done` or `missing`: it was gone already, or its whole calendar is |

Everything else is a `GoogleCallError`, as today: its kind and a short code, never Google's text, an address or a token.

## `@/modules/tasks` (new reads)

`listForPersonalCalendar(tx, { from, keep })` and `personalCalendarFingerprint(tx, { from, keep })`: see [data-model.md](../data-model.md#reads-in-tasks).
