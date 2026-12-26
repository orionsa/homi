# Contract: addresses, actions and the job

Everything here needs the `calendar` and `tasks` switches. While either is off in production, pages answer "page not found", actions refuse and nothing is synced (AC-6.8). Without the Google settings (spec 011), the screen says it isn't set up here.

## The screen: `/profile/google-calendar`

For adults, about themselves only. Opened from a "Google Calendar" card in Profile and from the notification.

| State | What it shows |
| --- | --- |
| Not connected | what will appear and where; that Homi can't see their other calendars; that changes are made in Homi; "Connect Google Calendar" (AC-1.1). After a cancel, that nothing was saved (AC-1.3) |
| First sync going | the account, and that it's working and they can leave (AC-1.5) |
| Up to date | the account, when it was last updated, that it worked, "Disconnect Google Calendar" (AC-1.6) |
| Not getting through | the same, with since when, and that Homi keeps trying (AC-5.3) |
| Calendar deleted | what happened, and "Start again" with a new "Homi" calendar (AC-5.1) |
| Access withdrawn | what happened, and "Connect Google Calendar" (AC-5.2) |
| Being removed | that the calendar is being removed. If that doesn't work: that it may have to be deleted by hand in Google (AC-6.3) |

"Disconnect" asks first. It says the "Homi" calendar will be removed, with anything the adult added to it (AC-6.1).

## Google's round trip

The export's two addresses (spec 011, contracts/routes.md), with one addition:

| Address | Change |
| --- | --- |
| `GET /google/connect` | `?for=calendar` asks for the calendar permission and needs this spec's switches. Any other value of `for` is "page not found". Without it: the export, unchanged. |
| `GET /google/callback` | the signed `state` says what it's for. For the calendar: save the connection, return to `/profile/google-calendar`, and start the first sync after the response. A `state` without it counts as the export's, so a visit under way during a deploy still works. |

## Actions

| Action | Input | What |
| --- | --- | --- |
| `disconnectCalendarAction` | none | ends the caller's own connection and removes the calendar after the response |

No action or address takes a member's or a connection's id, so there's nothing to aim at someone else's (AC-6.6).

## After a change

`syncHouseCalendarsAfterResponse(houseId)` in `src/lib/calendar/sync-after.ts`, called after:
- the tasks and events actions;
- a notification button that worked, in the app and on the phone.

`removeCalendarsAfterResponse()`, called after leaving, removing a member, deleting the house and disconnecting.

Both do nothing without the Google settings, and never throw into the action.

## Job

| Name | Schedule | What |
| --- | --- | --- |
| `google-calendar-sync` | every 5 minutes | first pending removals, also while the switch is off; then the calendars that differ, up to 20 adults (research R4). Its own transactions. Locally: `npm run job -- google-calendar-sync` |

## Settings

None new.
