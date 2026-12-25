# Implementation Plan: A new look for Homi

**Branch**: `012-new-look/plan` (planning); each task gets `012-new-look/<task-id>` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/012-new-look/spec.md` (approved 2026-12-25, PR #156)

## Summary

Restyle the whole app in two looks, Ocean and Night blue, without changing what it does. Production keeps today's design until the owner turns the new one on, all at once.

**How:**

- **Both designs live in the same components.** An attribute on the page, `data-look`, says which one is on. Colours, corners and type sizes change through the design tokens. What tokens can't do is written next to the old style with a `look:` prefix. Removing the old design later means deleting the old half (R1).
- **One release switch, `look`.** On previews and locally it's always on, like every feature. On previews and locally the old design can still be shown, so both can be compared and tested (R2, R3).
- **Both designs are tested until the old one is gone.** The browser tests already run four times (two phones, two languages). Two of the four now run in the old design, so the design production shows never goes untested, and the tests don't take longer (R3).
- **Summary cards are worked out from what each page already reads.** No new query, nothing stored. Small pure functions decide the number, the bars and the sentence (R6).
- **The database changes once, late, in a pull request of its own:** a `look` column for the house, and the switch made readable to visitors. Everything before it needs no database change, so it can be built while spec 011 is (R4, R9).

No new package, no new service, no new address.

Decisions and their reasons: [research.md](research.md). Contracts: [the look and its colours](contracts/look.md), [summary cards](contracts/summary-cards.md), [components](contracts/ui-components.md). Data: [data-model.md](data-model.md). Checking by hand: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24: unchanged

**Primary Dependencies**: unchanged: Next.js 16, React 19, Tailwind 4, Radix UI, next-intl 4, lucide icons. Google Sans comes through `next/font/google`, as Noto Sans does.

**Storage**: one new column, `identity.houses.look`; one new row in `platform.release_switches`; one new read rule for visitors ([data-model.md](data-model.md))

**Testing**:

- Vitest: the contrast of every colour pair in all four combinations; the summary functions; components.
- pgTAP: the column's rules, who may change it, and that visitors can read the `look` switch and nothing else.
- Playwright: phones in both designs (R3), the frame on computers, and a production-mode run that turns the switch on and off.
- Test names start with `012 AC-x.y`.

**Target Platform**: as spec 006: phones from 320 px, computers from 1024 px

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**: spec 006's targets, still met (AC-6.6). A signed-in screen makes no extra database trip. A visitor's screen makes one small one (R4).

**Constraints**: start and end only, Hebrew first; `main` releasable after every merge; the old design unchanged in production until the switch; free tiers

**Scale/Scope**: about 75 screens; about 60 shared components, 49 of them with styles that change; 6 summary cards. Outside `src/ui`, only 8 files carry their own card or line styles today.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to the spec. ui-ux.md and houses-and-members.md change in the pull requests that build each part. | Pass |
| II. Module boundaries | Identity owns the `look` column, its rule and its command. Summary cards are composed in the app layer from each module's public reads. No module imports another anew. | Pass |
| III. Data safety | The column sits on `identity.houses`, which already has audit columns, the audit log and house isolation. Old accent colours stay until the clean-up. | Pass |
| IV. Every acceptance criterion tested | Each maps to a test named `012 AC-x.y` and a quickstart step. AC-6.6 (speed over the real network) and AC-6.7 (two weeks in production) are manual-only, with their closest automated checks (R10). | Pass |
| V. Simplicity and zero cost | No new package or service. No second set of components. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | All styling stays in `@/ui`; the 8 files outside it move onto shared pieces. Logical directions only. | Pass |
| VII. Reviewable by a human | 16 tasks, one part of the app each, checked against the mockups. | Pass |
| VIII. Public repository, production-ready | The switch hides everything until release. Showing the old design is refused in production (R3). Visitors gain one yes/no value, no personal data. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty: keeping two designs in one component is temporary, and T015 removes it.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **Previews show the new look from the first task, half finished.** Previews always show every feature. So until the last screens are done, a preview mixes new and old, including the previews of the export (spec 011). Production isn't affected. A link in the component gallery switches a preview back to today's design.
2. **Money's three tiles become two.** The summary card takes over "expenses", with its note about estimates. "Income" and "left" stay as tiles under it. Nothing is lost, and the same number isn't shown twice.
3. **"Left" could be misread on Money.** The tile means income minus expenses. The card means what's left of the budgets. So the card says "left in budgets" in full.
4. **After the day's last appointment,** Today's card counts to-dos and all-day events, not the appointments that are over. With none of those, there's no card.
5. **A trip that's already under way isn't "next".** Events' card shows the next event that hasn't started. The current one stays in the list below.
6. **Members' colours are lighter in Today's bars,** because a blue member would vanish on Ocean's blue card. Their avatar keeps the exact colour, with a white ring.
7. **Green and orange texts get slightly darker in light mode.** Today's shades are a little too pale on the new tinted backgrounds. They stay clearly green and orange.
8. **"Something went wrong" and "Page not found" are unstyled today.** They get the new design too.

## Build order

Each task is one pull request into `main`, or part of a batch. "Covers" lists the spec's acceptance criteria.

1. **T001 — The two looks.** The `look` feature, `getDesign()`, both colour sets, corners and type sizes, Google Sans, the `look:` prefix, the gallery's switch, the contrast test, and the browser tests' split. Covers AC-1.2, AC-1.3, AC-4.4 (part), AC-6.1 (part), AC-6.4 (part).
2. **T002 — Basic pieces.** Buttons, cards, chips, form fields, rows, pop-ups, messages, pickers and empty states, in the gallery. Covers AC-1.4, AC-1.5, AC-4.1–AC-4.4.
3. **T003 — The frame.** Top bar, menu, sidebar, "+", section bars, and the error and "not found" pages. Covers AC-5.1–AC-5.4.
4. **T004 — The summary card.** `SummaryCard`, its three kinds of bars and `HeroPanel`, in the gallery. Covers AC-3.7, and the edge cases on long names, large amounts, zoom and motion.
5. **T005 — Today.** Covers AC-3.1–AC-3.4, AC-3.6, AC-3.8 (Today's part), AC-6.5.
6. **T006 — Money.** The card, tiles, charts, lists, and the amount on the expense form. Covers AC-1.7, AC-3.5, AC-3.9 (part), AC-4.5.
7. **T007 — Tasks and the calendar.** Covers AC-3.1 (part), AC-3.9 (part).
8. **T008 — Shopping,** with shopping mode. Covers AC-3.1 (part).
9. **T009 — Events, Documents and Notifications.** Covers AC-3.1 and AC-3.8 (their parts).
10. **T010 — Everything else signed in:** settings, members, profile, guided setup, and every form. Covers AC-1.1 (part).
11. **T011 — Visitors' screens:** homepage, privacy, terms, sign-in, joining, creating a house, no house; the phone's bar colour and the installed app's loading colour. Covers AC-1.6.
12. **T012 — The database change, on its own:** the column, the switch's row, the visitors' read rule, and the new version of the create-house function. Nothing uses them yet (R4). Covers AC-2.4, AC-2.5 (database part).
13. **T013 — Choosing the look.** House settings, creating a house, and the switch for visitors. Covers AC-2.1–AC-2.6, AC-6.2 (part).
14. **T014 — The last checks and the release.** The production-mode test that turns the switch on and off, a last walk through every screen (spec 011's included), speed, the documents and release notes. Then the owner turns `look` on. Covers AC-1.1, AC-6.1–AC-6.4, AC-6.6.
15. **T015 — Remove the old design from the code,** two weeks after the release and only when the owner agrees. Covers AC-6.7 (part).
16. **T016 — Remove what's left of it from the database,** in the pull request after (R4). Covers AC-6.7 (part).

*Changed with the task list (2026-12-25): the release and the database clean-up became tasks of their own (T014, T016), so each can be reviewed in one sitting.*

**With spec 011 (the export):**

- T001–T011 change no database, so they can be built and merged while the export is being built.
- T012 needs every other pull request with a migration merged first. It takes the next free number at that point (R9).
- Both specs edit `messages/*.json`, `FEATURES` and the money settings screen. Whichever merges second is updated from `main`.

**Owner first:** nothing until T014, when you turn the switch on.

## Project Structure

### Documentation (this feature)

```text
specs/012-new-look/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R10
├── data-model.md              # the column, the switch, the visitors' rule
├── quickstart.md              # checking by hand
├── contracts/
│   ├── look.md                # which design shows, the colours, the gallery's address
│   ├── summary-cards.md       # each card's number, bars, sentence and link
│   └── ui-components.md       # new and changed @/ui pieces
├── checklists/requirements.md
└── tasks.md                   # 16 tasks
```

### Source Code (repository root)

New or changed in this spec:

```text
src/ui/
├── tokens.css                 # [data-look="ocean"], [data-look="night"]; new "hero" and "bright" colours
├── looks.ts                   # the two looks' ids (T015 removes palettes.ts)
├── fonts.ts                   # Google Sans beside Noto Sans
├── contrast.test.ts           # every pair, both looks, both modes
├── DesignProvider.tsx         # useDesign() for browser components
└── components/                # SummaryCard, SummaryBars, HeroPanel, LookPicker (new); the others restyled

src/lib/
├── look.ts                    # getDesign(): today's design, or a look
└── release-switches.ts        # FEATURES gains "look"; visitors' read (T013)

src/app/
├── globals.css                # the look: prefix
├── layout.tsx, manifest.ts    # data-look, phone bar and loading colours
├── error.tsx, not-found.tsx
├── dev/ui/                    # the gallery's Look switch
└── (app)/(shell)/summary/     # one pure function and one component per summary card

src/modules/identity/          # `look` in the schema, createHouse, updateHouse, getCurrentMember (T013)

supabase/
├── migrations/00NN_house_look.sql   # next free number (T012)
└── tests/house_look.test.sql

tests/e2e/
├── look/                      # the new look's own tests
└── production-look/           # the switch on and off, after the other production tests
playwright.config.ts           # which design each phone project runs in
```

**Structure Decision**: the existing single app. Styling stays in `src/ui`; the summary cards' arithmetic stays next to the pages that show it, since it joins several modules' reads and belongs to none.

## Risks

| Risk | What we do |
| --- | --- |
| A change for the new look alters today's design in production | Old classes stay as they are, new ones carry `look:`. Two of the four phone test runs stay in the old design. |
| A screen is missed | T014's test opens every page of the app and fails on any element that still has an old card outline or the old typeface. |
| A summary number disagrees with its list | The functions take the very data the page draws, and tests compare the two in the seeded house (SC-005). |
| The two specs collide in the database | One migration, in its own task, after the export's open one is merged (R9). |
| A deploy gets ahead of its migration | T012 ships the column before T013's code reads it (R4). |

## Complexity Tracking

None.
