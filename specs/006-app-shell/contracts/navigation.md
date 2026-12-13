# Contract: navigation and quick add

What the drawer (phones) and the sidebar (computers) list, in what order, and when. The lists are in `src/app/(app)/(shell)/navigation.ts` (research R6). Their unit tests check this table exactly.

## The list

| Order | Item | Hebrew | English | Address | Shown when | Added by |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Today | היום | Today | `/` | always | T003 |
| 2 | Tasks | משימות | Tasks | (its spec) | its spec's switch | a later spec |
| 3 | Money | כסף | Money | `/money` | `finance` switch | T007 (in #82) |
| 4 | Shopping | קניות | Shopping | (its spec) | its spec's switch | spec 005 |
| — | *(divider)* | | | | | |
| 5 | Events | אירועים | Events | (its spec) | its spec's switch | a later spec |
| 6 | Documents | מסמכים | Documents | (its spec) | its spec's switch | a later spec |
| 7 | House settings | הגדרות הבית | House settings | `/settings/house` | `houses` switch | T003 |
| 8 | Members | בני הבית | Members | `/members` | `houses` switch | T003 |
| 9 | Profile | פרופיל | Profile | `/profile` | always | T003 |
| — | *(divider)* | | | | | |
| 10 | Sign out | יציאה | Sign out | (the existing sign-out action) | always | T003 |

**Notes on the list:**

- Items without a screen yet (Tasks, Shopping, Events, Documents) aren't in the code until their spec adds them. The order above is where they go.
- The Hebrew for Today, Tasks, Money, Shopping, House settings, Members, Profile and Sign out is already used in the app or in ui-ux.md.

**"Shown when":**

- A switch allows an item when it's on in production, or anywhere outside production (spec 001).
- **Always** means no switch.

**What's shown above the list:** the Homi logo, then the house's emoji (if any) and name, cut with "…" if long.

## Current item

- **Which item:** the one whose address the current address starts with, choosing the longest match. Every `/money/...` marks Money; `/` marks Today only on `/` itself.
- **How it's marked:** visually (the accent colour and a filled background) and for screen readers (`aria-current="page"`).
- **On a tap:** it's marked at once, before the new screen arrives (R10).

## Quick add ("+")

| Kind | Hebrew | English | Address | Shown when | Added by |
| --- | --- | --- | --- | --- | --- |
| Expense | הוצאה | Expense | `/money/expenses/new` | `finance` switch | T007 (in #82) |
| Shopping item | פריט לקנייה | Shopping item | `/shopping/add` | `shopping` and `finance` switches | spec 005, T010 |
| Task, event | | | (their specs) | their switches | later specs |

**Rules (spec AC-1.6):**

- **No kinds shown:** there's no "+". This is so on `main` before money, and in production while money is off.
- **One kind:**
  - "+" opens its address directly;
  - its label in the sidebar names the kind ("+ הוצאה" / "+ Expense");
  - the floating button's accessible name is "Add expense" / "הוספת הוצאה".
- **Several kinds:**
  - "+" opens a small menu listing them;
  - the sidebar's label is "+ הוספה" / "+ Add".
- **Where it isn't shown:** guided setup and the quick-add screens themselves.

## Which screens have the frame

Every screen under `src/app/(app)/(shell)/` (R5). Today that's:

- home (`/`);
- members (`/members`, `/members/[id]`, `/members/kids/new`);
- profile;
- house settings;
- with #82, every `/money/...` address.

**Not framed:**

- guided setup (`/setup/...`);
- `/new-house`, `/no-house` and `/join/...`;
- sign-in;
- the homepage, privacy and terms;
- the error and not-found pages;
- `/dev/...`.

## Top bar

- **A part's main screen** (`/`, `/money`, `/members`, `/profile`, `/settings/house`): the menu button (under 1024 px) and the screen's title.
- **Screens inside a part:** "Back" to the screen above, as each page says today, and the title. The drawer is still reachable from the main screens, and the sidebar is always there on computers (spec AC-1.8).
