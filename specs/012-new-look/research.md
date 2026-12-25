# Research: A new look for Homi

The decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-25. Earlier specs' decisions still hold.

## R1. Two designs in the same components

- **Decision:** `<html>` gets `data-look="ocean"` or `data-look="night"` while the new look is on, and no `data-look` otherwise.
  - **Tokens first.** `tokens.css` sets each look's colours, corners and type sizes under `[data-look]`, after the palettes. Most of the change needs nothing else.
  - **Then a `look:` prefix.** `@custom-variant look (&:where([data-look], [data-look] *))` in `globals.css`. A component keeps its classes and adds new ones: `border-border look:border-transparent`.
  - **Then `useDesign()` or `getDesign()`,** only where the content differs, such as a summary card.
- **Checked:** compiled with the project's Tailwind 4.3.5. `look:` classes come after plain, `hover:`, `lg:` and `dark:` ones, so they win; `twMerge` keeps both halves. Two consequences for the builder:
  - `look:p-3` also beats `lg:p-4`. Where the old class differs at `lg:`, restate it as `look:lg:…`.
  - An old `hover:` class still beats a plain `look:` one, because hovering is more specific. Restate it as `look:hover:…`.
- **Rationale:** about 49 component files change. One file per component keeps behaviour, keyboard handling and tests in one place, and removing the old design is a mechanical deletion.
- **Alternatives:**
  - **A second set of components:** every fix during the build would be made twice, and behaviour would drift.
  - **Replacing the old design without a switch:** production would be half restyled for weeks (constitution VIII).
  - **A long-lived branch:** tried as a phase branch and dropped (decision #72); it would also collide with spec 011.

## R2. Which design shows

- **Decision:** `getDesign()` in `src/lib/look.ts`, once per request: `{ kind: "current", palette }` or `{ kind: "look", look }`. Its rules are in [contracts/look.md](contracts/look.md). It uses `isReleased("look")`, so previews and local runs show the new look and production follows the switch.
- Before T013 every house is Ocean, since there's nothing to choose with. The switch has no row until T012, and a feature without a row counts as off in production.
- **Rationale:** one place decides; pages and components never read the switch themselves.

## R3. Seeing and testing the old design until it's removed

- **Decision:** a cookie, `homi-design=current`, shows today's design. It counts only when `HOMI_ENV` isn't `production`; there it's ignored, whoever sends it.
  - The gallery has a link that sets it and one that clears it, so the owner can compare the two on one preview.
  - Playwright sets it through each project's `storageState`. `phone-ios-he`, `phone-android-en` and `desktop-he` run in the new look; `phone-ios-en`, `phone-android-he` and `desktop-en` in the old one.
- **Why it matters:** without it, every browser test would run in the new look from T001 on, and the design production really shows would only be covered by the few production-mode tests.
- **Checked:** contexts that tests open themselves (`browser.newContext`) inherit the project's `storageState`. Four test files clear all cookies mid-test; they keep the design cookie with a small helper.
- **The few tests that check a colour** (theme, gallery, create house, house settings, profile, home) read their expected values from the design the project runs in.
- **Alternatives:**
  - **An environment variable and a third copy of the app:** longer CI, and no use to the owner on a preview.
  - **A request header:** it would also go to Supabase and be refused there as a cross-site request.
  - **All four projects in both designs:** twice the time for little more.

## R4. The database change, and visitors

- **Decision:** a new column `identity.houses.look`, `'ocean'` by default, beside `accent_palette`, which stays untouched until T016. Every existing house is on Ocean without touching a row's meaning (AC-2.4), and turning the switch off brings back the old accent (AC-6.3).
- **Creating a house:** a second version of `identity.create_house` takes the look. The old one stays until T016, because the code running during the deploy still calls it.
- **Visitors:** signed-out people can't read `platform.release_switches` today, so sign-in and the homepage couldn't follow the switch (AC-6.2). They get to read one row, `look`, and only its name and value. The read runs in the existing visitor transaction, once per request, only in production and only when signed out. If it fails, today's design is shown and the page still works.
- **Two steps:** after a merge, Vercel deploys the code while the migration runs, in either order. Every page reads the house, so code that asks for a missing column would break every page. T012 adds the column; T013, merged later, reads it.
- **Alternatives:**
  - **Reusing `accent_palette` with two new values:** turning the switch off would have lost each house's old accent.
  - **An environment variable for visitors:** needs a redeploy to flip, and members and visitors could see different designs.

## R5. Colours

- **Decision:** the values in [contracts/look.md](contracts/look.md), from the approved mockups. New tokens:
  - `hero` (the summary card) with `hero-foreground`, `hero-muted` (quiet text on it) and `hero-bar` (an unfilled bar);
  - `bright` (aqua or apricot) with `bright-foreground`, for "+" and filled bars.
  - `accent` stays the colour of main buttons, links and focus rings: deep blue in light mode, the bright colour in dark mode.
- **Checked:** every pair passes in all four combinations: text at 4.5:1 or more, outlines and filled bars at 3:1. The lowest text is 4.84:1. It took three corrections:
  - success `#15803d` → `#166534` and warning `#b45309` → `#92400e` in light mode. On the tinted backgrounds they were between 3.9:1 and 4.5:1;
  - Night blue's unfilled bars in dark mode, darker, so filled ones stand out.
- **Members' colours on the summary card:** the exact ones are too close to the card in most combinations (under 1.5:1). Bars use the member's colour mixed with 55% white (at least 3.3:1 on every card). Avatars keep the exact colour and get a ring in `hero-foreground`.
- **Over budget:** the words sit in a light chip in the danger colour, not directly on the card, where red isn't readable.
- Where member or category colours are drawn on ordinary cards, they're unchanged.

## R6. Summary cards

- **Decision:** one pure function per card in `src/app/(app)/(shell)/summary/`, given what the page already read: no new query, no stored value. Rules, wording and edge cases: [contracts/summary-cards.md](contracts/summary-cards.md).
- **Checked:** each page already has what its card needs:
  - `listToday` returns start times and people, in Today's order;
  - `getDashboard` has the month's summary and the budgets, with the estimated part;
  - `listTasks("mine")` and `listWaitingForMe` have due dates and start times;
  - `listEvents` is soonest first; `DocumentSummary` has `daysToExpiry` and `leadDays`;
  - a shopping list has its count, and shopping mode its ticks, including those not saved yet.
- **Today's countdown** runs in the browser from the day's list of timed things, so moving on to the next one needs no request. The server sends its own "now" for the first paint, so the two agree. It redraws each minute and when the person comes back to the tab, and asks the server again if the house's day has changed.
- **Rationale:** the card can't disagree with the list, because both are drawn from the same values.
- **Alternatives:** queries of their own (slower, and two places to keep right); a stored summary (decision #89 already refused one).

## R7. The typeface

- **Decision:** Google Sans, Latin and Hebrew subsets, weights 400–700, through `next/font/google`, served from Homi's own address. It's in the installed Next.js's font list, under the SIL Open Font License.
- **Size:** 48 KB for both subsets, the same as Noto Sans's (measured 2026-12-25).
- **Loading:** a browser downloads only the typeface a page uses, but Next.js also asks it to fetch preloaded ones early. Until T014 only Noto Sans is preloaded, so production fetches nothing extra; T014 swaps them.
- **One family for both languages** also ends the small mismatch in weight between Hebrew and Latin words on one line.

## R8. Charts and the hatched pattern

- **Decision:** the charts of decision #90 keep their shapes, tables and patterns, and only change colours and corners. Hatching uses `hero-foreground` lines on the summary card and stays as it is elsewhere (AC-1.7).
- Must stays green and nice-to-have red, through the existing status tokens.

## R9. Building beside spec 011

- **Facts:** all pull requests share one test database. The `migrate-test` check fails when two open pull requests both add a migration (decision #62). Migrations must also reach a database in number order. Spec 011 has built 0040 and named 0041–0043 for later tasks.
- **Decision:** this spec has one migration, in T012, opened only when no other pull request with a migration is open. It takes the next free number then. If some of spec 011's are still unbuilt, those take the numbers after it, which only changes file names in its task list.
- T001–T011 have no migration, so the check simply skips them.

## R10. What can't be fully automated

| Criterion | Why | Closest automated check |
| --- | --- | --- |
| AC-6.6, speed | Needs the real network and test address | A test counts database transactions per screen: signed-in screens have as many as before |
| AC-6.7, two weeks in production | It's a period of real use, then a decision | T015's and T016's tests: no old palette, `look:` prefix or switch is left in the code or the database |
