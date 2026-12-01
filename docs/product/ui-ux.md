# UI/UX and theme

The app is designed for a phone held in one hand, right-to-left in Hebrew first, and should feel like your house's app rather than a generic tool. The technical side of the component library is in [ui-components.md](../architecture/ui-components.md).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-01: Exact money and date format, the same in both languages (spec 001, T009).
- 2026-12-01: Signed in, the member's own language and look apply on every device (spec 001, T022).

## Navigation

*(Default assumed; confirm or change.)*

- A bottom bar with five tabs: **Today**, **Tasks** (including the calendar), **Finance**, **Shopping**, **More** (Events list, Documents, House settings, Profile).
- A **+ button** that's always visible opens quick add for an expense, a task, an event or a shopping item.

## Today screen

- Waiting for my answer (task requests)
- Today's appointments, events and what's due; upcoming events a few days ahead
- Open-pool tasks due soon
- The current shopping list at a glance
- This month's spending against budget
- Upcoming renewals
- The setup checklist, until setup is complete

## Speed targets

*(Default assumed; confirm or change.)*

- An expense in under 5 seconds
- A task in under 10 seconds
- A shopping item in one tap from suggestions

## Personalization

- **Members:** profile photo and a member colour, used everywhere: task chips, calendar items, avatars and charts.
- **House:** name, emoji or icon, cover photo at the top of Today, and an accent colour from a set of ready-made palettes that look good in both light and dark mode.
- **Dark mode:** follows the phone by default, or set manually.
- **Small celebrations:** a short animation when a task is done or the shopping is finished.

## Language and layout

- Hebrew by default, right-to-left. English left-to-right, chosen per user.
- Dates as day/month/year with slashes, for example 02/03/2026. Amounts as ₪ before the number with thousands separators and agorot, for example ₪1,250.00. Both look the same in Hebrew and English.
- Before signing in, the app uses the browser's language: English if the browser prefers English, otherwise Hebrew.
- After signing in, the member's own language and look (follow device, light or dark) apply, on every device; both are changed on the profile screen and take effect at once. New members start in Hebrew, following the device.

## Basics

*(Default assumed; confirm or change.)*

- Large tap targets for use in a supermarket aisle.
- Readable contrast in both themes.
- Friendly empty states that say what to do first ("No tasks yet. Add the next doctor's appointment.").
