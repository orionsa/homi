# Research: App shell, navigation and desktop layout

Decisions for [spec.md](spec.md), with their reasons. Each has an id (R1, R2…) that the plan, contracts and tasks refer to.

## R1 — Where the time goes today, and the region

**Decision**:

- Pin the app's server region in code: `vercel.json` with `"regions": ["dub1"]` (Dublin, next to Supabase's eu-west-1 in Ireland).
- Measure before and after with one script (R12).
- Do the code changes in R2 only if the measurements still miss the targets.

**Rationale**:

- **How a request works today.** A members' screen talks to Supabase many times, one after another:
  - the proxy checks the sign-in with Supabase Auth (`src/proxy.ts`, `getUser`, an HTTP call);
  - the page checks it again (`getSession`, another `getUser`);
  - it reads the membership in one transaction;
  - each release switch it checks is its own transaction (`isReleased`);
  - each list the page shows is its own transaction.
- **What a transaction costs.** Each is at least four round trips: `begin`, the role and claims `set_config`, the queries, `commit`. Money's screen adds about ten more queries.
- **The measured cost.**
  - On this Mac the money screen took about 0.17 s (spec 003 notes), where each round trip is under a millisecond.
  - From Vercel's default US region to Ireland, each round trip is about 70–90 ms. That's how the product owner saw 3–6 s.
- **Why a file.** The owner changed the region in Vercel's settings on 2026-12-11. Writing it in `vercel.json` keeps it reviewable and stops it drifting back. The Hobby plan allows choosing one region.

**Alternatives considered**:

- **Moving the databases to the US:** the users are in Israel, the projects would have to be recreated, and the app then sits far from its users instead.
- **Caching pages:** every screen is per member and per house, with changing money. Caching adds staleness risk for no gain once the region matches.

## R2 — Fewer trips to the database (only if R1 isn't enough)

**Decision**: in this order, measuring after each step and stopping as soon as the targets (spec AC-3.3) are met:

1. **One read for all release switches:**
   - `readReleaseSwitches()` reads every row of `platform.release_switches` in one query;
   - it's cached for the request (React `cache`);
   - `isReleased(feature)` uses it.

   A screen that checks two switches then makes one query instead of two transactions.
2. **One transaction for what the frame needs:** the membership and the switches, read together, once per request. The navigation needs both on every screen.
3. **Sign-in check in pages from the token:**
   - pages call `getClaims()` instead of `getUser()`;
   - this checks the sign-in token's signature with the project's published keys, with no call to Supabase Auth, when the project uses asymmetric signing keys;
   - the proxy keeps `getUser()`, so the session is still refreshed and checked with Supabase Auth on each request.

   This needs its own decision-log entry and, if the projects still use the legacy shared secret, a runbook step for the owner to switch on signing keys in Supabase (free).

**Rationale**:

- After R1, each round trip costs about 1–2 ms, so these matter much less.
- Each step is small, separately testable, and reversible.
- Doing them only when measured keeps to principle V (no change without a present need).

**Alternatives considered**:

- **All of a page's reads in one transaction:** a larger change to every page's code for a few milliseconds once in-region.
- **Reading through Supabase's Data API:** decision #21 keeps all reads on our own server code.

## R3 — The drawer

**Decision**: a `NavDrawer` component in `@/ui`, built on the Radix Dialog that `BottomSheet` already uses (`src/ui/primitives/sheet.tsx`), opening from the start edge.

- **From Radix:** focus kept inside, Escape and a tap outside close it, the rest is hidden from screen readers (spec AC-1.4, AC-1.5).
- **Our own small additions:**
  - **Swipe to close:** pointer events on the panel. A drag of more than a third of its width towards its edge closes it; less springs back.
  - **The phone's back gesture:** opening pushes one history entry, and the browser's back closes the drawer instead of leaving the screen. Closing the drawer by other means removes that entry again.
  - **Width:** at most 85% of the screen and at most 320 px (spec edge case).
  - **Reduced motion:** with reduced motion on, it appears without sliding (`motion-safe:` classes).

**Rationale**:

- Radix is already in the project and already gives the accessibility the spec asks for.
- The swipe and back additions are about 40 lines, each tested.
- No new package (principle V).

**Alternatives considered**:

- **`vaul`** (a drawer library): a new dependency for one gesture, and it is built for bottom sheets first.
- **A CSS-only drawer (checkbox hack):** no focus handling, and it fails AC-1.5.

## R4 — Narrow and wide, without a flash

**Decision**:

- **The switch is CSS only,** at Tailwind's `lg` breakpoint (1024 px), which is exactly the spec's line between narrow and wide.
- **Both versions are in the page.** The server sends the menu button and the sidebar together:
  - under `lg`, the sidebar is hidden and the menu button and floating "+" show;
  - from `lg`, the opposite.
- **The drawer itself** renders only when opened (client state).
- **Crossing `lg`:** a listener closes an open drawer, so nothing stays open on the wrong layout (spec edge case).

**Rationale**:

- The server doesn't know the screen's width. Rendering both and letting CSS choose gives the right first paint at every width.
- Nothing typed is lost when the width changes, because the screen's content isn't remounted.

**Alternatives considered**:

- **Choosing in JavaScript after load:** a visible jump on every first paint.
- **Guessing from the user agent:** wrong for desktop windows made narrow, and for tablets.

## R5 — Which screens get the frame

**Decision**:

- **A route group:**
  - the members' screens move into `src/app/(app)/(shell)/`, whose `layout.tsx` draws the frame;
  - guided setup stays at `src/app/(app)/setup/`, outside it;
  - visitors' screens are already outside `(app)`.
- **No address changes.** Route groups don't appear in addresses.
- **The frame's data:** the shell layout reads the navigation's facts on the server and passes them to client parts as plain props:
  - the house's name and emoji;
  - which parts are released (R2's one read);
  - the quick-add kinds.

**Rationale**:

- The frame is drawn once per layout, not per page.
- Setup and visitors' screens stay as they are by not being inside the group (spec AC-1.9, FR-006).
- Moving files keeps every address, so links, tests and bookmarks keep working.

**Alternatives considered**:

- **Each page drawing the frame itself:** repeated code, easy to forget on a new page.
- **One layout that hides the frame on certain paths:** a hidden list of exceptions to maintain.

## R6 — What the navigation lists

**Decision**: one list in `src/app/(app)/(shell)/navigation.ts`. Each entry has:

- an id;
- a message key;
- an icon;
- an address;
- its release switch (or none);
- its group (parts of the app, then the house's items, then sign-out).

The layout filters it by the switches (R2) and by what exists. The quick-add kinds are a second list of the same shape (kind, message key, address, switch). Money adds its entry to each list in the task that moves money onto the frame (plan, build order).

**Rationale**:

- One place says what's listed and in what order (spec AC-1.2, AC-2.1), and its tests check the order and the switch rules.
- Adding tasks or shopping later is one entry each.
- The list lives in the app layer, not in a module: navigation is about screens, and modules don't import screens (principle II).

**Alternatives considered**:

- **Each module exporting its own entry:** makes modules know about screens and icons.

## R7 — Widths and two columns

**Decision**: three layout pieces in `@/ui`, used by every screen in place of each page's own `max-w-md`:

- **`PageBody`:** the content area, at most 1200 px (spec AC-2.2).
- **`Columns`:** main and aside. Stacked on narrow screens (aside first or last, as the page says). Side by side from `lg`, at a 2:1 split with the aside on the end side (spec AC-2.3).
- **`FormWidth`:** at most 640 px (spec AC-2.5).

Visitors' screens and guided setup use **`CenteredCard`**: one column at every width, framed as a card with the logo from `lg` (spec AC-2.6).

**Rationale**:

- Screens don't restyle primitives (principle VI). Shared pieces keep the widths the same everywhere, and the gallery shows each one.
- Tests can find the pieces by their landmark roles and check their sizes.

**Alternatives considered**:

- **Tailwind classes on each page:** the same numbers in 20+ places.

## R8 — The section bar

**Decision**: a `SectionTabs` component in `@/ui`: a `nav` with links.

- **Current section:** marked `aria-current="page"`.
- **Narrow screens:** it scrolls sideways. The current one is scrolled into view on load, and the edge fades where there's more.
- **Wide screens:** every section is shown.
- **Each link** is at least 44 × 44.

Money uses it on every money screen (spec AC-5.1, AC-5.2).

**Rationale**: links, not ARIA tabs, because each section is its own address: back and forward and bookmarks work, and the screen reader hears "navigation" with a current page.

**Alternatives considered**:

- **ARIA tabs:** they promise switching inside one page, which isn't what happens.
- **A "More" menu for extra sections:** hides sections behind a second tap (spec SC-001).

## R9 — First names next to avatars

**Decision**:

- **A pure function** in `@/ui`, next to `initials.ts`: `memberLabels(members)`. It gives each member the first word of their display name, or their full name when another current member of the house shares that first word (spec AC-4.1).
- **Rows show the label:**
  - `MemberRow` and money's `MoneyRow` show it next to the avatar;
  - a row with no room on a 320 px phone cuts the label with "…", never the amount.
- **Full name on demand** (spec AC-4.2): `Avatar` gets a `title` on computers, and a long press shows the name in a small popover on phones.

**Rationale**:

- One function decides labels, so every list agrees.
- It's pure, so the clash cases (same first word, same full name, one-word names, Hebrew and English) are unit-tested exhaustively.

**Alternatives considered**:

- **Longer initials:** the product owner chose first names (2026-12-11).

## R10 — Showing that it's working

**Decision**:

- **Links:**
  - The members' `loading.tsx` stays: Next.js shows it at once on a link tap, because the loading boundary is prefetched.
  - Navigation items mark themselves pending at once with Next.js's `useLinkStatus`, and the tapped item shows as current before the new screen arrives (spec AC-3.1).
- **Buttons:** they already show a spinner and refuse a second press (`Button` `loading`). A test checks every form's submit uses it.
- **Undo:**
  - The toast store gets `updateToast(id, …)`.
  - Pressing "Undo" no longer closes the toast. It turns into "Undoing…" with no timer, then "Undone" (or the refusal's reason), then closes after the usual time.
  - The page refreshes, so the item reappears (spec AC-3.2).
  - The toast's action becomes our own button inside the toast: Radix's action closes the toast on click.

**Rationale**: these are the smallest changes that cover every case the owner hit, and each is testable in the browser with a slowed network (Playwright route delays).

**Alternatives considered**:

- **A global progress bar:** less precise than marking what was tapped.
- **Optimistic updates everywhere:** a much larger change, and it can show data the database then refuses.

## R11 — Testing at desktop size

**Decision**:

- **Two new Playwright projects:** `desktop-he` and `desktop-en` (Desktop Chrome, 1440 × 900).
- **What they run:**
  - every test in `tests/e2e/shell/`: navigation, widths, two columns, feedback;
  - one layout check per members' screen in `tests/e2e/shell/layouts.spec.ts`: no sideways overflow, nothing overlapping or cut, and the expected columns, at 1024, 1280 and 1440 px.
- **The phone projects** run the shell tests too, plus a 320 px check.
- **Feature tests** stay on the phone projects. Behaviour doesn't change with width, and running them twice would double the e2e time.

The constitution's testing line changes from "end-to-end tests at phone size" to "at phone and desktop size". The amendment is in this plan's pull request: 2.0.0 → 2.1.0, a section added to principle VI's practice.

**Rationale**:

- The spec's acceptance criteria for computers need tests at computer size (principle IV).
- Keeping feature tests phone-only keeps CI time about where it is.

**Alternatives considered**:

- **Every test on desktop too:** about double the e2e time for little extra cover.
- **Screenshots compared pixel by pixel:** fragile across fonts and platforms, and slow to review.

## R12 — Measuring speed

**Decision**:

- **The script:** `scripts/measure-speed.ts` (Playwright, run by hand, not in CI). It:
  - signs in as Admin A on a given address;
  - opens each main screen 10 times;
  - saves a change 10 times (with money: adds and deletes an expense; before money: changes the profile's name and back);
  - prints the 9-of-10 time and the slowest for each.
- **What it reads** from `.env.local` (never committed):
  - `TEST_USER_PASSWORD`;
  - Vercel's "Protection Bypass for Automation" value, the one the test project's jobs already use (architecture.md, jobs), sent as the `x-vercel-protection-bypass` header because the test address is behind Vercel's sign-in.
- **Production:** it refuses production, which has no test logins. There the owner times the same steps by hand, and the release notes record both (spec AC-3.3, AC-3.4).

**Rationale**:

- The targets are about the deployed app over a real network, which CI can't reproduce.
- A repeatable script makes before/after numbers comparable and puts them in the pull request.

**Alternatives considered**:

- **Timing in CI against the preview:** the preview's network path isn't the users', and it would need the bypass secret in GitHub.
- **Real-user monitoring:** a new service (principle V).

## R13 — No release switch for the frame

**Decision**: the frame is built without a release switch. Each task leaves every screen complete and usable, and is reviewed and approved before merge.

**Rationale**:

- A switch would mean keeping two layouts for every screen (old and new) until release, for a change the owner wants everywhere.
- Principle VIII asks that production never shows half-built features. Each task here is whole on its own: the frame with navigation first, then wider screens, and so on. Production moves from one complete layout to the next.

**Alternatives considered**:

- **A `shell` switch:** double the layout code and tests for several weeks.
