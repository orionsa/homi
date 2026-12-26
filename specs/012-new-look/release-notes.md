# New look release notes (T014)

The last check before the new look goes live, and then the `look` release switch.

## Change log

- 2026-12-25: First version (task T014). Speed not measured yet (see "Speed").
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What's new

- **A new design on every screen:** tinted pages, white cards with large round corners and no outlines, one solid button per card or form, and the Google Sans typeface in Hebrew and English.
- **Two looks to choose from**, Ocean (the default) and Night blue, in House settings → House colours. The house chooses once for everyone, in place of the accent colour. Light or dark mode is still each person's own choice.
- **A summary card** at the top of Today, Money, My tasks, a shopping list, Events and Documents: one big number and the few facts that matter now.
- **Visitors' screens** (the homepage, sign-in, privacy, terms, and the screens for people without a house) are in Ocean, in the device's mode.
- **Nothing else changes:** every screen, button, rule and permission works as before. The app icon stays as it is.

## What you turn on

- **`look`** in production, with the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod`. Nothing else is needed: no setting and no new deployment. It takes effect on the next screen each person opens, signed in or not.

While it's off, production shows today's design with each house's accent colour.

## How to go back

Run the same statement with `false`. Today's design is back on the next screen, with the accent colour each house had. A house's choice of look is kept for when you turn it on again.

This works until T015 removes today's design. T015 waits for two weeks with `look` on in production, and for your agreement.

## Good to know

- **The installed app** may keep its old white loading screen until Homi is installed again. Phones store that colour when the app is installed.
- **The typeface is now fetched early**, so words don't change shape while a page opens. Until you turn `look` on, production's pages also fetch it without using it, once per device (about 50 KB). Turn `look` on soon after merging and this doesn't matter.

## Speed

**Not measured on the real network yet** (SC-006). What's checked automatically: a signed-in screen makes no more database transactions than before, and a signed-out one makes one more, to read the switch.

Judge it in production after turning `look` on: open five screens, and each should show in about a second, as before. `npm run measure:speed` can time the test address instead, if its settings are in your `.env.local` (README, "Measuring speed").

## 1. Checked by Claude (2026-12-25)

On this pull request's code, with Chrome's engine. CI repeats every automated test, in Safari's engine too.

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-004 (automated part) | `npm run check:ac` | **Pass.** 37 of 38 criteria named in automated tests. The other, AC-6.7, is T015's. Earlier specs still pass. |
| Every screen | AC-1.1, AC-1.3, AC-1.6, AC-4.1 | `tests/e2e/look/every-screen.spec.ts` opens every page there is, at 320 px, in both looks, light and dark | **Pass.** No screen needed a fix, the export's included. |
| The switch, off, on and off again | AC-6.1–AC-6.3 | `tests/e2e/production-look/switch.spec.ts`, on a production build | **Pass.** |
| Both designs stay tested | AC-6.4 | `tests/boundaries/both-designs.test.ts` | **Pass.** |
| Trips to the database | AC-6.6 (closest automated check) | `tests/integration/look-transactions.test.ts` counts them on Today, Money, Tasks, Events, Documents, a shopping list and House settings | **Pass.** The same in both designs. |

SC-001 (it no longer looks like a generic application) and SC-002 (each main screen's fact is clear within 5 seconds) are yours to judge.

## 2. Checked by the product owner

- On the preview link: [quickstart.md](quickstart.md), scenarios 1–4, in both looks. Then decide on SC-001 and SC-002.
- After turning it on in production: quickstart, scenario 5.

In [pre-production checks](../../docs/pre-production-checks.md), for your next round on a real phone: the status bar and loading screen in the new look, and Today's minutes after a break.

- Date and result: **2026-12-26, closed by the product owner:** the switch is on in production, and in the owner's testing there "everything seems to be working". This is an overall result: the scenarios weren't recorded one by one. T015 and T016 (removing the old design) still wait for two weeks with `look` on, so 2027-01-09 at the earliest, and for the owner's agreement.

## 3. Follow-ups

*(None yet.)*
