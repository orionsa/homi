# UI/UX and theme

The app is designed for a phone held in one hand first, with a real layout on computers too, right-to-left in Hebrew first, and should feel like your house's app rather than a generic tool. The technical side of the component library is in [ui-components.md](../architecture/ui-components.md).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-01: Exact money and date format, the same in both languages (spec 001, T009).
- 2026-12-01: Signed in, the member's own language and look apply on every device (spec 001, T022).
- 2026-12-01: The Homi logo: a check that becomes the roof, white on teal, with a Latin "Homi" wordmark (product owner).
- 2026-12-01: The Homi loader while a screen loads (product owner).
- 2026-12-02: Before signing in, the app is always in Hebrew, whatever the browser's language (product owner).
- 2026-12-05: Home-screen icon files made from the logo (T035).
- 2026-12-09: A language switch before sign-in (Hebrew or English), remembered by the browser until someone is a member (spec 004; product owner).
- 2026-12-11: Navigation chosen: a sidebar on computers and a drawer on phones, with an always-visible + button, in place of the bottom bar default; screens use the width on computers (spec 006; product owner).
- 2026-12-18: Today's budget section, right after the bills (spec 009, accepted with the spec; plan).
- 2026-12-11: Speed targets for opening screens and saving changes, and how they're measured, replace the assumed defaults (spec 006, AC-3.3, AC-3.4).
- 2026-12-16: Today's sections and their order, and the notification bell (spec 008) (product owner).
- 2026-12-17: Which of Today's sections sit in which column from 1024 px, as built (spec 008, T019).
- 2026-12-18: The speed script also times the money dashboard on a month a year back (spec 009, T004).
- 2026-12-19: Today's Renewals section, right after Coming up (spec 010, accepted with the spec; plan).
- 2026-12-25: Today opens with its summary card in the new look, above "Waiting for my answer" (spec 012, T005).
- 2026-12-25: In the new look, Money opens with a card with the month's expenses and what's left in the budgets (spec 012, T006).
- 2026-12-25: In the new look, upcoming events open with a card with the next event that hasn't started, and documents with the soonest one in "Renew soon" and its days left; tapping the card opens it (spec 012, T009).
- 2026-12-25: In the new look, a shopping list opens with a card with how many items it has and who is going shopping; in shopping mode, how many are in the cart, with a bar per item (spec 012, T008).
- 2026-12-25: In the new look, "My tasks" opens with a card with how many of its tasks are due this week, by day (spec 012, T007).
- 2026-12-25: In the new look, visitors' screens are in Ocean, in the device's mode; the logo inside the app takes the look's colour, with "Homi" in Google Sans Bold; the app icon stays teal (spec 012, T011).
- 2026-12-25: In the new look, a house chooses one of two looks, Ocean or Night blue, in place of its accent colour (spec 012, T013).
- 2026-12-25: The new look is ready to release: production shows it once the `look` switch is on ([release notes](../../specs/012-new-look/release-notes.md); spec 012, T014).
- 2026-12-22: Small celebrations move to phase 3, after some real use ([overview](00-overview.md#phases)) (product owner).
- 2027-01-02: On a computer, connecting Telegram shows a QR code to scan with the phone; on a phone it opens Telegram (spec 016).

## Navigation

Chosen by the product owner on 2026-12-11; the details are in [spec 006](../../specs/006-app-shell/spec.md).

- **The parts of the app**, listed in this order: **Today**, **Tasks** (including the calendar), **Money**, **Shopping**. Then the house's items: Events list, Documents, House settings, Members, Profile. Then **Sign out**. Each part is listed only once it exists and its release switch allows it.
- **On phones** (under 1024 px wide): a menu button at the top opens the list as a drawer from the start edge (the right in Hebrew).
- **On computers** (1024 px and wider): the same list is an always-visible sidebar on the start edge, and screens use the width (for example money's totals beside its list).
- A **+ button** that's always visible opens quick add for an expense, a task, an event or a shopping item: a round button in the bottom end corner on phones, at the top of the sidebar on computers. With one kind to add, it opens that kind straight away.

## Today screen

In this order (spec 008), each part hidden when it's empty, and shown only while its part of the app is released; with nothing at all, "Nothing needs you today". One column on phones; from 1024 px, 1–3 in the wide column and 4–9 beside them (research R13).

1. Waiting for my answer (task requests), with Accept and Decline
2. Today: appointments and timed events by time, all-day and multi-day events, to-dos due today, and my own overdue to-dos
3. Open-pool tasks due within 2 days, with "I'll take it"
4. Coming up: events from tomorrow to 3 days ahead
5. Renewals: documents inside their renewal window or expired whose renewal isn't done, expired first, then soonest, each with who has its task or "open pool" (spec 010)
6. The current shopping lists, each with how many items it has, and who's going shopping
7. Bills waiting and bills that need a new payer
8. This month's spending against budget: spending in budgeted categories against the sum of their budgets, and each category at 80% or more (spec 009)
9. The setup checklist, until setup is complete

**The summary card** (spec 012, only in the new look and while Tasks is released): between the house's card and "Waiting for my answer", a coloured card with the next thing today that has a time. Starting within an hour, it counts the minutes down by itself; later than that, it shows the start time. It shows the title, who has it (or who takes part in the event) and "+1" when something else starts at the same moment, and a tap opens the thing. Under it, the day from 07:00 to 22:00 by the half hour, longer when something is outside those hours, each appointment in its assignee's colour, and an event or one nobody has in a neutral one. When the last timed thing has started, it shows how many other things are on today's list. With none of those, there is no card.

**The bell:** in the top bar on phones and in the sidebar on computers, with the number of notifications not yet read; it opens the notification list ([notifications.md](notifications.md#the-notification-list)).

## Speed targets

Agreed in spec 006 (2026-12-11), after the first money test showed requests of 3–6 seconds.

- **Something happens at once:** within a tenth of a second of any tap that opens a screen or changes something, something on screen shows it's working (the tapped item marked, a loader, a button's spinner).
- **Opening a screen** or moving to another part of the app finishes in under **1 second**, 9 times out of 10.
- **Saving a change** and seeing it on screen finishes in under **1 second**, 9 times out of 10.
- **Nothing** takes more than **2 seconds**.
- **Adding things** *(default assumed; confirm or change)*: an expense in under 5 seconds and a task in under 10, from tapping "+" to saved; a shopping item in one tap from suggestions.

**How they're measured:** as a signed-in member, in a house with a month of data, over a normal phone connection.

- **Test address:** `scripts/measure-speed.ts` (README, "Measuring speed") signs in as Admin A, opens Today, Members, Profile, House settings (and Money, once it's on the frame, plus the money dashboard on a month a year back from spec 009) 10 times each, and saves the profile's name 10 times. It prints the 9-of-10 time and the slowest per step. A first, untimed open of each screen lets a sleeping server start; it's printed on its own line.
- **Production:** it has no test logins, so the product owner times the same screens by hand on a phone over mobile data (spec 006 quickstart, Scenario 4, step 5).
- **Recorded:** each pull request that may change speed shows the script's table, and each release's notes record both measurements.

## Personalization

- **Members:** profile photo and a member colour, used everywhere: task chips, calendar items, avatars and charts.
- **House:** name, emoji or icon, cover photo at the top of Today, and an accent colour from a set of ready-made palettes that look good in both light and dark mode.
- **House colours, in the new look** (spec 012): in place of the accent colour, the house chooses one of two looks: **Ocean** (deep blue with aqua, the default) or **Night blue** (night blue with apricot). Any adult can change it in House settings. It shows at once while choosing, and for everyone else on their next screen. Each look has a light and a dark mode, and which of those shows is still each member's own choice.
- **Dark mode:** follows the phone by default, or set manually.
- **Small celebrations (phase 3):** a short animation when a task is done or the shopping is finished.

## Brand

The Homi logo is a check mark whose long stroke continues into a roof: a home where things get done. It was chosen by the product owner on 2026-12-01.

- **App icon:** white mark on a teal tile (`#0f766e`, the default teal accent). The icon is always teal, whatever palette a house picks, because the home-screen icon is fixed when the app is installed.
- **Inverted:** teal mark on white, for light surfaces inside the app (for example the sign-in screen).
- **Wordmark:** the Latin word "Homi" in Noto Sans Bold, in teal, in both languages. There is no Hebrew wordmark.
- **In the new look** (spec 012): inside the app the mark and the word take the look's main colour (deep blue, or aqua or apricot in dark mode), and the word is in Google Sans Bold. The drawing and the app icon don't change.
- **Sizes:** drawn to read at 16 px (browser tab) and to fit Android's round crop.
- **Files:** master drawings in [`docs/brand/`](../brand/): `homi-icon.svg` (app icon), `homi-icon-inverted.svg`, `homi-icon-maskable.svg` (full-bleed, for Android), `homi-mark.svg` (the mark alone, in the colour of the text around it). The browser-tab icon is a copy of `homi-icon.svg`; the home-screen icons are made from them by `npm run icons`: the rounded tile at 192 and 512 px and the full-bleed drawing at 192 and 512 px for Android (`public/icons/`), and the full-bleed drawing at 180 px for iPhone, which rounds the corners itself (`src/app/apple-icon.png`).

## Loading

While a screen loads, the Homi loader sits in the middle of the screen: the logo's roof draws in, then the check, then both leave again, in a loop of about a second and a half, in the house's accent colour. Screen readers hear "Loading…". If the phone is set to reduce motion, the whole logo stays still and only fades gently. Buttons keep their own small spinner.

## Language and layout

- Hebrew by default, right-to-left. English left-to-right, chosen per user.
- Dates as day/month/year with slashes, for example 02/03/2026. Amounts as ₪ before the number with thousands separators and agorot, for example ₪1,250.00. Both look the same in Hebrew and English.
- Before signing in, the app is in Hebrew, right-to-left, whatever the browser's language, unless the visitor chooses English with the language switch on the homepage, privacy page or sign-in screen. The browser remembers that choice, and it also applies to the screens for people without a house, since there's no member language to use yet.
- In the new look (spec 012), the screens before signing in, and the ones for people without a house, are in Ocean, following the device's light or dark mode.
- After signing in, the member's own language and look (follow device, light or dark) apply, on every device; both are changed on the profile screen and take effect at once. New members start in Hebrew, following the device.

## Basics

*(Default assumed; confirm or change.)*

- Large tap targets for use in a supermarket aisle.
- Readable contrast in both themes.
- Friendly empty states that say what to do first ("No tasks yet. Add the next doctor's appointment.").
