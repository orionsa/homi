# UI component library

Every screen is built from one shared library in `src/ui/`. Screens never restyle a primitive; if a variant is missing, it's added to the library. Product-side look and feel is in [ui-ux.md](../product/ui-ux.md).

## Change log

- 2026-11-30: First version.
- 2027-01-02: New `--hover` colour (`bg-hover`) behind every hovered or pressed row and card (`rowLook`, a pressable `Card`, chart rows, calendar days), because `--muted` also fills their chips and icon tiles, which disappeared. Buttons, tabs, the menu and the trend chart's columns keep `--muted`. `/money/bills` has `Columns`, with the category pie beside the list.
- 2026-12-25: Google Sans is preloaded instead of Noto Sans (spec 012, T014).
- 2026-12-25: `LookPicker` (spec 012, T013): the house's two looks as one choice, native radio buttons like `PalettePicker`, each a small page in its own colours with a check on the chosen one. The house forms show it in the new look, and `PalettePicker` in today's design.
- 2026-12-25: Events, Documents and Notifications in the new look (spec 012, T009): each notification is a card, for its buttons. A fact on `SummaryCard` with no letters in it, such as "18:00–19:30", runs in the page's direction, as it does on a row.
- 2026-12-25: `TotalRow`, the total under a list of amounts; `ListSection` can have a small heading for a group of rows (`titleSize`), a line above it in today's design (`lineAbove`), and a heading of its own among its children (spec 012, T008).
- 2026-12-25: The calendar in the new look (spec 012, T007): each day of `CalendarWeek` is a card on a phone and the week one card on a computer; `CalendarMonth` is one card with no lines. The week or month switcher sits in a `HeroPanel`.
- 2026-12-25: Money in the new look (spec 012, T006): `SummaryTiles` draws two tiles without `expenses`, which the summary card has; charts have rounder corners and no lines between their rows; `MoneyRow`'s detail goes onto a second line instead of being cut; `RowEmoji` (new) is the emoji at a row's start; `ListSection` takes a `label` when it has no heading.
- 2026-12-25: `ListSection` and `SectionTitle` (spec 012, T005): a list with its heading, one card in the new look and plain on the page in today's design. `RowList` gains `cards` (a card per row) and two more ways of spacing rows in today's design; `SummaryCard` gains `more` ("+1"). `TextLink`'s `row` has a quiet fill in place of its outline in the new look.
- 2026-12-25: Button gains `external` (spec 011, T007): with `href`, a plain link to an address that isn't a Homi screen, in the same tab ("Connect Google Drive") or a new one ("Open in Google Sheets").
- 2026-12-25: The new look's base (spec 012, T001): two looks, `ocean` and `night`, beside today's design; the `look:` prefix; Google Sans; new tokens. See "Two looks" below.
- 2026-12-25: `SummaryCard`, `SummaryBars` and `HeroPanel` (spec 012, T004), in the gallery only until the screens use them. `Avatar` gains `ring` for a card in the look's colour; `hatchOnHero` draws an estimated bar there; an error in a field on a `HeroPanel` sits on a light chip, since red isn't readable on the colour.
- 2026-12-25: The frame in the new look (spec 012, T003): the menu and the sidebar are a panel in the look's own colour, with Today, Tasks, Money and Shopping large (`NavList` items take a `size`); "+" is `bright`, 64 px on phones; the top bar has no line and its buttons are filled; `SectionTabs` are filled chips. The error and "not found" pages use the shared pieces. New `on-hero` class and `hero-soft` colour; the big number's sizes are named `text-summary…`, since `text-hero` is also a colour.
- 2026-12-25: The basic pieces in the new look (spec 012, T002): cards, sheets, dialogs and messages without outlines and with 28 px corners, fully rounded buttons with a quiet fill for the secondary one, filled chips, rows with a soft fill behind their icon. `RowList` (new) draws what's between a list's rows. A document's long state goes onto two lines instead of sticking out, in the new look only. Props are unchanged.
- 2026-12-19: `FileRow` (spec 010, T012): a document's one file: a PDF's or a photo's icon, its name and size, "Open" (a link that opens a new tab), and "Replace" and "Remove" when given; every text passed in. The `ExternalLink`, `FileImage` and `RefreshCw` icons; `FileText` is also the Documents item in the navigation.
- 2026-12-19: `DocumentRow` (spec 010, T007): one document in a list, one link: its name, its type, whose it is (a member's avatar and a chip in their colour, or a car icon and its name), its expiry date and how far away it is (a warning once it expires), and its renewal state in words as a chip. Its words are in the `documents` messages (`documents.types`, `documents.row`).
- 2026-12-18: `TextLink` (spec 009): text that is a link, `inline` (a category's name on its budget bar) or `row` (Today's budget lines), at least 44 px tall; screens no longer style `next/link` themselves.
- 2026-12-18: The first chart pieces (spec 009, T009; research R6): `ProgressBar` (a budget's bar: solid real part, hatched estimated part after it, full past 100% with "Over budget by ₪…" in words), `ShareBar` (one bar in two parts, each part's name, amount and share under it) and `ChartTable` (the visually hidden table every chart draws with its numbers, for screen readers). One hatch for every estimated amount (`src/ui/hatch.ts`), and `sharesOf`, whole percentages that add up to 100. Their words are in `ui.chart`.
- 2026-12-18: The rest of the charts (spec 009, T010): `PieChart` (slices as SVG arcs from the top, clockwise, estimated parts hatched; the rows under it are the tap targets), `TrendChart` (months as columns, oldest at the start edge so on the right in Hebrew; income and expenses with what's left as a marker, or a single series with a reference line that steps and the word "Over budget" above a column past it; months without data are gaps) and `ComparisonBars` (a bar up or down from a zero line, the change in shekels and percent, or "new"). A chart's hidden table is now inside a hidden box, since a table ignores `sr-only`'s 1px width and widened the page.
- 2026-12-09: `Select` (spec 003, T009): a labelled choice from a list on the phone's own picker, for "paid by" and the payment method; it looks like Input. Button gains `expanded` and `controls` for a button that shows or hides part of the page ("More details"); the `Banknote` icon for empty money lists; `ChevronUp` and `ChevronDown` (not mirrored) for moving a category up or down (T022).
- 2026-12-12: Button gains `wrap`, so a long typed name (a category's) goes onto more lines beside other buttons instead of pushing them under it; the `Eye` and `EyeOff` icons, for hiding and showing a category again (spec 003, PR #82's second test round).
- 2026-12-11: `Spinner` is exported for buttons that aren't `Button` (profile's chips, spec 006, T005).
- 2026-12-11: The screens on the frame's pieces (spec 006, T004): home in two columns from 1024 px, forms at most 640 px, members by first name (full name when two share it). A table says which screen uses which piece.
- 2026-12-14: The calendar (spec 007, T004; decision #77): `CalendarWeek` (a list of days on a phone, seven columns from 1024 px; a bar's pieces line up because a bar keeps its row) and `CalendarMonth` (weeks from Sunday; each day one button that opens its full list in a `BottomSheet`, with up to two things drawn and "+N more"). They only draw: the page lays items out with the tasks module's `layoutWeek` and `layoutMonth` and passes the result in, with every word already translated.
- 2026-12-15: `PeriodSwitcher` (spec 007, T013): previous, the period's name, next, as links; the calendar uses it for weeks and months. `MonthSwitcher` is now a `PeriodSwitcher` for months and looks the same.
- 2026-12-17: `NotificationBell` (spec 008, T007): a link to the notification list with a bell and the unread count, 1–9 or "9+", hidden at 0, at the end corner; named with the count in words. In the top bar on phones and the sidebar on computers (T008).
- 2026-12-17: `NotificationRow` (spec 008, T008): one notification in the list, one link with its title, text and when, and an unread dot and bold title; the `CheckCheck` icon for "Mark all as read". TopBar draws `NavMenuProvider`'s new `end` (the bell) at its end under 1024 px, and NavList takes a `bell` at the end of the logo's row, for the sidebar.
- 2026-12-14: `EventRow` (spec 007, T012): one event in a list, one link with its title, when, place and who takes part; no owner or status (AC-6.7). The `events` navigation icon (`CalendarDays`) and `Unlink`, for taking a task out of an event. Input gains `onKeyDown` (Enter adds a guest's name instead of sending the form).
- 2026-12-14: Input gains the `time` type, for an appointment's start and end (spec 007, T009).
- 2026-12-14: `TextArea` (spec 007, T006): a labelled field for several lines (a task's description), looking like Input, typed text in its own direction; the `tasks` navigation icon (`ListChecks`); `Pencil` is exported for "Edit" buttons.
- 2026-12-14: NavList's items take a `count` (a number and what it counts, for screen readers), shown at the item's end and hidden at 0: tasks waiting for the person's answer next to Tasks (spec 007, T008).
- 2026-12-14: Task row and photo grid (spec 007, T003): `TaskRow` (one task in a list, one link; the assignee as a chip in their colour, or "Open") and `PhotoGrid` (thumbnails three to a row, each opening full size in a `BottomSheet`; optional remove buttons and an "Add photo" tile). `CalendarClock` and `ImagePlus` join the icons. Their words are in the `tasks` messages.
- 2026-12-12: Shopping item row (spec 005, T007): `ShoppingItemRow`, in the gallery on the list and in shopping mode. Shopping mode uses Checkbox's existing large size (`lg`, 56 × 56); Checkbox gains `userText` (a typed label keeps its direction) and `describedBy` (the item's details are read after its name). `Pencil` joins the icons. Its words are in the `shopping.item` messages.
- 2026-12-13: Shopping's screens (spec 005, T008): `Combobox` gains `onTextChange` (the text as it's typed, for fetching suggestions), `keepTypedOnBlur` (default on; off for an add field that adds only on Enter or a tap) and `createFirst` ("Add …" first, or the suggestion that is exactly the typed name, so Enter always means what was typed; the arrow keys reach the other suggestions) and `maxSuggestions` (default 6; shopping shows 8, research R3). `navIcons.shopping` (a cart). Shopping's screens in the table below.
- 2026-12-11: Money on the frame (spec 006, T007): money's screens in the table below; `MoneyRow`'s `person` gains `label`, the payer's first name beside the avatar (from `memberLabels`). Chip gains `wrap`, for long text that wraps rather than sticking out of a narrow column (MoneyRow's statuses). From 1024 px a MoneyRow's detail and chips share one line.
- 2026-12-11: CenteredCard gains `width="reading"` (at most 672 px) for the privacy and terms pages, whose long text is hard to read at 480 px (spec 006, T003).
- 2026-12-11: The frame's pieces (spec 006, T002): NavDrawer (Radix's dialog from the start edge, with swipe and back to close; `primitives/sheet.tsx` gains `side: "start"`), NavList, SideNav, TopBar with NavMenuProvider, QuickAddButton, SectionTabs, PageBody, Columns, FormWidth, CenteredCard, HomiLogo, and `memberLabels`. Avatar shows the full name on hover and a long press; MemberRow shows a label (first name) and its detail on one line; a toast's action is our own button, and with a `pendingLabel` it keeps the toast open while it runs (`updateToast`). Navigation icons by name (`navIcons`), because the server can't hand icon components to the browser.
- 2026-12-19: Category colours (decision #91): `categoryColors` (24: the 12 member colours, then 12 lighter ones, `--category-13`…`--category-24`), `isCategoryColor`, `categoryColorBackground`; `ColorPicker` takes `colors` and crosses out `taken` ones; `CategoryPicker` and charts accept any of the 24. `ShareBar`'s parts are green and red by default (must and nice-to-have). The estimate hatch is now thin, lighter stripes over the part's full colour (`src/ui/hatch.ts`), drawn at the same pixel size in the pie as on the bars (`HatchPattern`'s `unitsPerPixel`).
- 2026-12-09: The money components (spec 003, T006, T007): AmountInput, CategoryPicker, SegmentedControl, MonthSwitcher, Combobox, MoneyRow and SummaryTiles. Chip gains the `info` and `estimate` tones and `userText` (a typed name, cut with "…"); BottomSheet's Escape closes only a combobox's open suggestions; Input gains `dir="ltr"` (numbers typed left to right, lined up with the page's start) and `autoFocus`. Shared money words are in the `money` messages namespace.
- 2026-12-08: `UserText`, and `Text`'s `userText`: text a person typed (names, house names) keeps its own direction, so a Hebrew name on an English screen keeps its word order and is cut at its own end. `MemberRow` uses it for the name (found in manual testing of spec 002).
- 2026-12-07: Card gains `labelledBy` (the id of its heading), so a card section is a named region for screen readers (spec 002, T017).
- 2026-12-07: CoverPhoto: the house's cover across the top of a card, decorative (spec 002, T016).
- 2026-12-07: MemberRow: one member in a list, the whole row a link when it opens something (spec 002, T015).
- 2026-12-07: Input gains the `date` type and `max`; Link2 and Share2 icons; ChecklistCard's list is a section named by its title (spec 002, T010, T011).
- 2026-12-07: ColorPicker, PalettePicker, EmojiPicker, Steps, PhotoPicker and ChecklistCard (spec 002, T007, T008). The pickers are native radio buttons hidden inside a 44 × 44 label, so arrow keys move inside a group and forms send the choice; the gallery tests measure the label and count each group as one Tab stop. PhotoPicker shrinks the picture on the phone (`src/lib/photos/resize.ts`) and hands it to its form as a file.
- 2026-12-05: The full component gallery (T034): every component in every variant, size and state, with language, theme and palette switches in the address (decision #47); its end-to-end tests check direction, dark mode, the accent palettes, axe accessibility and tap sizes.
- 2026-12-05: BottomSheet, Dialog and Toast built (T033), on Radix's Dialog, AlertDialog and Toast in shadcn's style; their own enter and leave animations (no animation library); the `overlay` colour for the dimmed layer; focus goes back to what opened a sheet or dialog; `Toaster` in the root layout; Radix's scroll-lock style gets the page's nonce (decision #45).
- 2026-12-05: Anything pressable shows the hand cursor with a mouse (a base rule in `src/app/globals.css`); Tailwind leaves buttons with the plain arrow.
- 2026-12-04: Checkbox and EmptyState built (T032). Checkbox is Radix's checkbox (written in shadcn's style; `src/ui/primitives/checkbox.tsx`) with a visible label that toggles it; its tap area is 44 × 44 (56 × 56 large) around a smaller drawn box. EmptyState takes a Lucide icon rather than an illustration, like the rest of the set.
- 2026-12-01: Tokens built (T010): full token list, how the theme is applied, Tailwind's built-in colours switched off (decision #32).
- 2026-12-01: First components (T011): Text, Button, IconButton; how primitives are generated and adapted; directional icons.
- 2026-12-01: Input, Avatar and AvatarStack, Card, Chip (T012); how initials are made; a removable Chip needs `removeLabel`.
- 2026-12-01: `Button` takes an optional `href` (T021).
- 2026-12-01: The Homi logo files and the browser-tab icon (decision #35).
- 2026-12-01: `Loader`, the Homi loader, shown while members-only screens load.
- 2026-12-31: `SuggestingTextArea` (spec 014, T003): a text box for many lines with suggestions for the line the cursor is on and a button under it, for adding a whole shopping list. Shopping's three add fields use it (T004), so `Combobox` loses `onTextChange`, `keepTypedOnBlur`, `createFirst` and `maxSuggestions`, which only they used.
- 2027-01-02: `QrCode` (spec 016): a code to scan, drawn as SVG by Homi itself; `--scan-ink` and `--scan-paper` keep it dark on white in dark mode too.

## Foundation

- **Tailwind CSS** for styling, using logical properties only (`ms-`/`me-`, `ps-`/`pe-`, `start`/`end`), so every component works in Hebrew (RTL) and English (LTR) without changes.
- **shadcn/ui** as the starting point for interactive components. Its components are copied into the repository and built on Radix primitives, which handle keyboard use, focus and screen readers. We own and can read every line.
- **Our wrappers** in `src/ui/` define the API screens actually use: a small set of components with typed `variant`, `size` and `tone` props. Screens import from `@/ui`, never from shadcn files directly.
- **Icons:** Lucide. Directional icons (arrows, chevrons) flip automatically in RTL.
- **Cursor:** with a mouse, every button that can be pressed shows the hand; disabled ones show "not allowed" or nothing. One base rule in `src/app/globals.css` does this, so components don't each add `cursor-pointer`.
- RTL support in the chosen shadcn version is verified when the library is set up; anything missing is fixed in our wrapper.

## Design tokens

All colours, radii, spacing and type sizes are CSS variables, so themes change without touching components.

| Token group | Examples | Source |
| --- | --- | --- |
| Surface and text | `--background`, `--foreground`, `--muted`, `--hover`, `--border` | Light and dark sets. `--hover` is behind a hovered or pressed row or card, never `--muted`, which fills its chips and icon tile |
| House accent | `--accent`, `--accent-foreground` | The house's chosen palette (ready-made palettes that pass contrast checks in both modes) |
| Member colours | `--member-1` … `--member-12` | A fixed palette; each member picks one |
| Status | `--success`, `--warning`, `--danger`, `--info` | Fixed |
| Type scale | `display`, `title`, `subtitle`, `body`, `caption`, `label` | Fixed sizes and line heights, tuned for Hebrew |

Dark mode follows the phone by default, or the member's choice.

**As built (T010).** Values are in `src/ui/tokens.css`; `src/app/globals.css` turns them into Tailwind classes.

- Surfaces and text: `background`, `foreground`, `card`, `card-foreground`, `muted`, `muted-foreground`, `border`, `input` (form field outlines, 3:1 against the page), `ring` (the house accent).
- Status: `success`, `warning`, `danger`, `info`, each with a `-foreground` for text on top.
- Accent: `accent`, `accent-foreground`; palettes `teal` (default), `indigo`, `rose`, `amber`, `emerald`, `slate`.
- Member colours: `member-1` … `member-12`, with white `member-foreground` initials, the same in light and dark.
- Type scale: `text-display`, `text-title`, `text-subtitle`, `text-body`, `text-caption`, `text-label` (size and line height together). Body text is 16px.
- Radii `rounded-sm/md/lg/xl`; spacing in 4px steps (Tailwind's scale); `--tap-target` 44px.
- Fonts: Noto Sans and Noto Sans Hebrew, served from our own site by `next/font`.
- Only these colours exist as classes: Tailwind's built-in colours (`bg-red-500` and so on) are switched off.
- Each colour is `light-dark(<light>, <dark>)`. `<html>` gets a class (`system`, `light` or `dark`) and `data-palette`; `system` follows the phone without a reload. Both must be on `<html>`. `dark:` classes follow the same rule.
- **Loader:** the logo's roof and check draw in and leave again in a 1.4 s loop (keyframes `homi-roof` and `homi-check` in `src/app/globals.css`), in the accent colour. Only with `motion-safe`; with reduce motion on, the whole logo stays still and fades gently (`animate-pulse`). The mark's paths live once in `src/ui/brand.ts`.
- **Logo:** master SVGs in `docs/brand/` (see [ui-ux.md, Brand](../product/ui-ux.md#brand)). The browser-tab icon is `src/app/icon.svg`, Next.js's icon file convention, an exact copy of `docs/brand/homi-icon.svg`. `src/app/brand-icons.test.ts` fails if a copy drifts, the tile stops matching the teal accent, or the mark leaves Android's round safe zone.
- `src/ui/contrast.test.ts` reads `tokens.css` and fails if any text and background pair drops below WCAG AA (4.5:1) in either mode.
- Naming note for shadcn/ui: shadcn's own `accent` means a subtle hover background and `primary` means the brand colour. Here `accent` is the house brand colour, so generated primitives are mapped accordingly.

### Two looks (spec 012)

While the new look is built, every component can be drawn in two designs: today's, and the new look in one of its two sets of colours, Ocean (the default) and Night blue. `<html>` has `data-look="ocean"` or `"night"` in the new look, and `data-palette` in today's design. Exact values: [contracts/look.md](../../specs/012-new-look/contracts/look.md).

- **Tokens first.** `tokens.css` gives each look its own colours, and both looks larger corners, under `[data-look]`. The look's ids are in `src/ui/looks.ts`.
- **Then `look:` classes,** where a component's shape differs: `border-border look:border-transparent`. They also beat `lg:` classes (restate as `look:lg:…`), but not old `hover:` ones (restate as `look:hover:…`).
- **Then `useDesign()`** (`getDesign()` in server code), only where the content differs.
- **New tokens, in a look only:** `hero`, `hero-foreground`, `hero-muted` and `hero-bar` (the summary card and an unfilled bar on it), `bright` and `bright-foreground` ("+" and filled bars; never text on a light card), `member-bar-1` … `member-bar-12` (a member's colour mixed with 55% white, for bars on the summary card), and the type sizes `text-summary`, `text-summary-md` and `text-summary-sm`.
- **On the look's own colour:** the menu, the sidebar and `HeroPanel` are `look:bg-hero on-hero`. `.on-hero` (`tokens.css`) gives everything inside it its colours: text is `hero-foreground`, a quiet fill is `hero-soft`, and what's `accent` elsewhere is `bright`. A component in it needs no class of its own.
- **Rows:** a list of rows is a `RowList` with one `<li>` each: a line between them in today's design (`lines={false}` for a list that never had any), 12 px of space in the new look. What the row components share is in `src/ui/components/row-styles.ts`.
- **What doesn't change with the look:** members' and categories' colours, and success, warning, danger and info, which always come with words.
- **Typeface:** Google Sans for both alphabets, served from our own site by `next/font`, and preloaded. Noto Sans no longer is: only today's design uses it, until T015.
- `src/ui/contrast.test.ts` checks both looks in both modes.

## Primitives and icons (as built, T011)

- `components.json` configures the shadcn CLI (style radix-nova, `rtl: true`). Generated files go to `src/ui/primitives/` and are then **adapted to our tokens**: shadcn's `primary`/`destructive` become our `accent`/`danger`, every size is at least 44px, and the app-wide focus outline is kept. Each adapted file says so at the top.
- **Known CLI problem (4.23.0):** `shadcn add` writes `import { cn } from "cn"` and installs an unrelated npm package named `cn`. After any `shadcn add`, change the import to `@/ui/lib/utils`, run `npm uninstall cn`, and check `package.json` for other surprises.
- `cn()` in `src/ui/lib/utils.ts` joins classes with tailwind-merge, which is told about our type scale; otherwise it mistakes `text-title` for a colour and drops it.
- Icons come from `@/ui` (a curated set from Lucide in `src/ui/icons.tsx`). Icons that point along the line of reading (arrows, chevrons, sign in/out) are listed there and mirror automatically in right-to-left. Icons are decorative (`aria-hidden`); the button's text or `label` is its name.
- **Initials** (`src/ui/initials.ts`): the first letter of the first and the last word of the display name ("דנה כהן" → "דכ", "Sam Lee" → "SL"); one letter for a one-word name. An avatar is announced by the full name, never the initials. `AvatarStack` names the members hidden behind "+N".
- **Chip** takes either a `tone` or a `memberColor`, never both (type-checked). With `onRemove` it also needs `removeLabel` ("Remove Dana"), the name of its 44 × 44 remove button.
- **Money statuses on Chip** (spec 003): an estimate is `estimate` (dashed, muted: not a real amount yet), an expected bill is `info`, refunded is `success`, and nice-to-have and a former member are `neutral`.
- **Input** always shows its `label`; `hint` and `error` are linked to the field (`aria-describedby`), and an error marks it invalid. Body-size text (16px) stops phones zooming in.
- Component tests render to HTML with `react-dom/server` (no browser needed); behaviour in a real browser (mirroring, tap size, focus) is checked end to end.

## Components (first set)

| Component | Key props | Used for |
| --- | --- | --- |
| `Text` | `variant` (display / title / subtitle / body / caption / label), `tone` (default / muted / danger / success / accent), `weight`, `as`, `truncate`, `userText` | All text; no raw `<p>`/`<h1>` styling in screens. `userText` for anything a person typed |
| `TextLink` | `href`, `variant` (inline / row) | Text that is a link: a name beside its figures, a line on Today |
| `UserText` | `truncate` | Typed text inside another component or next to other text; keeps its own direction |
| `Button` | `variant` (primary / secondary / ghost / danger), `size` (sm / md / lg), `loading`, `icon`, `href` (link styled as a button), `external` (`same-tab` / `new-tab`: with `href`, a plain link to an address that isn't a Homi screen), `wrap` (a long typed name goes onto more lines) | Actions, and links to other screens |
| `IconButton` | `icon`, `label` (required, for screen readers), `variant`, `size` | Icon-only actions |
| `Chip` | `tone` or `memberColor`, `icon`, `onRemove`, `userText`, `wrap` (or `wrap="look"`, only in the new look) | Statuses, member tags, filters, categories |
| `Avatar` | `member` (photo or initials on member colour), `size`, `stack`, `ring` (a white ring, on a summary card) | People everywhere |
| `Card` | `padding`, `onPress`, `as`, `labelledBy` | Today screen blocks, list items |
| `ListItem` | `leading`, `title`, `subtitle`, `trailing`, `onPress` | Task, expense and document lists |
| `Table` | `columns`, `rows`, `emptyState` | Finance lists, history (stacks into cards on narrow screens) |
| `Checkbox` | `checked`, `label`, `size` (md / lg for shopping mode), `userText`, `describedBy` | Shopping mode, settings |
| `ColorPicker` | `legend`, `value`, `onChange`, `colorName`, `name`; `colors` (default the 12 member colours, or `categoryColors`), `taken`, `takenName` | A member's colour (1–12), or a category's (1–24), with colours other categories have crossed out |
| `PalettePicker` | `legend`, `value`, `onChange` (called at once, for a live preview), `paletteName`, `name` | The house accent palette; each swatch shows its own palette through `data-palette` |
| `LookPicker` | `legend`, `value`, `onChange` (called at once, for a live preview), `lookName`, `name` | The house's look (spec 012): both looks side by side, each a small page drawn in its own colours through `data-look` |
| `EmojiPicker` | `legend`, `value` (or null), `onChange`, `noneLabel`, `otherLabel`, `invalidMessage`, `name` | The house emoji: none, 24 suggestions, or any single emoji typed (`src/lib/emoji.ts`) |
| `PhotoPicker` | `label`, `kind` (member / cover), `photoUrl`, `member` (for initials), `name` (the form gets the shrunk file, and `<name>_remove` = "1" when removed), labels | Member photos and the house cover |
| `Steps` | `current`, `total`, `label` ("Step 2 of 3") | Guided steps such as creating a house |
| `ChecklistCard` | `title`, `steps` (`key`, `label`, `href`); nothing when empty | The setup checklist on the home screen |
| `CoverPhoto` | `src` | The house's cover on the home screen |
| `MemberRow` | `name` (full: the avatar), `label` (the text next to it, from `memberLabels`; defaults to `name`), `color`, `photoUrl`, `detail` (for example the role, on the same line), `href` (the whole row becomes a link) | The members screen |
| `Input`, `TextArea` | `label`, `hint`, `error` | Forms |
| `SuggestingTextArea` | `label`, `hint`, `error`, `value`, `onChange`, `suggestions` (names), `onPick` (which one, for which line), `onLineChange` (the line the cursor is on), `submitLabel`, `onSubmit`, `submitDisabled`, `busy` | Shopping's add field (spec 014): many lines, one per item, with a button under it. Enter makes a line; it grows to eight lines, then scrolls; suggestions for the cursor's line open below the button, reached with the down arrow from the last line |
| `QrCode` | `path`, `size` (both from `src/lib/qr.ts`), `label` (required, read out by screen readers) | A code to scan with the phone: connecting Telegram from a computer |
| `Loader` | `label` (required, read out by screen readers) | While a screen loads (`src/app/(app)/(shell)/loading.tsx`) |
| `AmountInput` | `label`, `errorMessage` (one per `parseShekels` reason), `defaultValue` (agorot), `onValueChange` (agorot or null), `name`, `required`, `autoFocus` | Money entry: the decimal keypad, "₪" at the start, typed left to right; never a fraction. A refused amount says why once the person leaves the field |
| `CategoryPicker` | `legend`, `categories` (`id`, `name`, `emoji`, `color`), `value`, `onChange`, `name` | Choosing an expense's category: a grid of emoji and name, radio buttons; hidden categories are left out by the caller |
| `MonthSwitcher` | `month` ("YYYY-MM"), `locale`, `hrefFor`, `label`, `previousLabel`, `nextLabel` | Previous month, the month's name, next month; links, so the month is in the address |
| `PeriodSwitcher` | `title` (already formatted), `previousHref`, `nextHref`, `label`, `previousLabel`, `nextLabel` | Previous, the period's name, next (a week or a month on the calendar); links, so the period is in the address |
| `NotificationBell` | `href`, `count`, `label` (the count in words: "3 unread notifications") | The bell with the unread count, 1–9 or "9+", none at 0; a 44 px link to the notification list (spec 008) |
| `NotificationRow` | `title`, `body`, `when` (formatted), `unread`, `unreadLabel`, `href` | One notification in the list: a link at least 44 px tall, with an unread dot at the start and a bold title while unread (spec 008) |
| `Combobox` | `label`, `options`, `value` (chosen: an id and name, or a new name with id null), `onChange`, `multiple`, `createLabel`, `removeLabel`, `maxLength`, `name` | Tags (several) and a store (one): suggests as you type, or "Create …". The form gets ids under `name` and new names under `${name}New`. A name typed but not picked is kept when the person leaves the field |
| `ShoppingItemRow` | `mode` (list / shop), `name`, `quantity`, `note`, `notMustLabel`, `carriedOverLabel`, `addedBy` (avatar and "Added by …"), `onOpen`; in shop mode `checked`, `onCheckedChange`, `openLabel` | One item of a shopping list: on the list the whole row opens it; in shopping mode the large checkbox ticks it and a pencil button opens it |
| `CalendarWeek` | `label`, `days` (`day`, `label`, `bars`, `todos`, `timed`), `rows`, `today`, `todayLabel`, `emptyLabel` | A week of the calendar (spec 007): bars, to-dos, then timed things in order, each a link; a list on a phone, seven columns from 1024 px with bars lined up across them |
| `CalendarMonth` | `label`, `weekdays`, `weeks` (`start`, `rows`, `days`: `day`, `label`, `inMonth`, `bars`, `barRows`, `shown`, `moreLabel`, `all`, `summary`), `today`, `todayLabel`, `closeLabel`, `emptyLabel` | A month of the calendar (spec 007): each day a button showing up to two things and "+N more"; it opens the day's list, where each thing is a link |
| `TaskRow` | `title`, `type` (todo / appointment) and `typeLabel`, `when`, `assignee` (`name`, `label`, `color`, `photoUrl`), `openLabel`, `forWhom`, `eventName`, `marks` (chips: `label`, `tone`), `faded`, `href` | One task in a list (spec 007, AC-4.4): the whole row is one link; the assignee's avatar and a chip in their colour, or "Open"; done tasks faded and struck through |
| `DocumentRow` | `name`, `typeLabel`, `owner` (`member`: `name`, `label`, `color`, `photoUrl`; or `car`: `label`, `carLabel`), `expiresOn`, `distance`, `urgent`, `state` (`label`, `tone`), `href` | One document in a list (spec 010, AC-3.2): the whole row is one link; the owner, type, expiry date and distance on one wrapping line; the renewal state always in words |
| `FileRow` | `kind` (`pdf` or `photo`), `name`, `size` (formatted), `open` (`label`, `href`), `replace` (`label`, `onReplace`, `disabled`), `remove` (`label`, `onRemove`, `loading`, `disabled`) | A document's one file (spec 010, AC-1.5, AC-6.4): "Open" opens Homi's own address in a new tab; only the buttons given are shown |
| `RowList` | `lines` (on by default; `false`, `"tight"`, `"gap"` or `"under"`), `cards`, `as` (`ul` or `ol`), `label` or `labelledBy` | A list of rows, one `<li>` each. In today's design a line between them, nothing, 4 or 8 px of space, or a line under each; in the new look 12 px of space, with `cards` each row on a card of its own (spec 012). |
| `ListSection` | `title` (or `label`, for screen readers only), `id`, `titleSize` (subtitle / label), `gap` (xs / sm / md), `lineAbove`, `loose`, `testId` | A list on a screen with its heading (spec 012). In the new look one card; `loose` when its rows are cards themselves, so the heading sits above them. In today's design it's plain on the page |
| `TotalRow` | `label`, `amount` (formatted) | The total under a list of amounts; under a line in today's design |
| `RowEmoji` | `emoji` | The emoji at a row's start (a category's), on a soft fill in the new look |
| `SectionTitle` | `id`, `size` (subtitle / label, in today's design) | A section's heading, in a card or above a list: quiet in the new look |
| `SummaryCard` | `value`, `unit`, `label`, `sentence`, `title`, `more` ("+1" beside it), `details`, `chip`, `bars` (a `SummaryBars`), `people` (`name`, `label`, `color`, `photoUrl`), `href` | The coloured card a main screen opens with, in the new look only (spec 012). `sentence` is all a screen reader hears, so it has every fact that's drawn; with `href` the whole card is one link named by it. The number is 64 px, 48 from six characters and 36 from ten, and always fits on one line. A title takes two lines at most, then "…". `chip` is a warning in words |
| `SummaryBars` | `kind` with `timeline` (`slots`, `nowIndex`, `startLabel`, `endLabel`), `columns` (`columns`: `letter`, `count`, `current`) or `share` (`of`, `filled`, `hatched`) | The bars on a summary card: a day by the half hour, a week by the day, a share. Hidden from screen readers, from the line's start, with no movement. `shareBars` works out a share's bars, the estimated part hatched |
| `HeroPanel` | children | The look's own colour as a panel, around a `PeriodSwitcher` or an `AmountInput`, which take their colours from it. No colour in today's design |
| `EventRow` | `title`, `when`, `location`, `participants`, `href` | One event in a list (spec 007, AC-6.5): the whole row is one link; no owner and no status (AC-6.7) |
| `PhotoGrid` | `photos` (`id`, `url`, `label`, `removeLabel`), `onRemove`, `add` (`label`, `onAdd`, `disabled`), `closeLabel` | Photos on a task or an event (spec 007): three to a row, each opening full size in a sheet; remove buttons named by their photo |
| `MoneyRow` | `amount` (agorot), `label`, `detail`, `emoji`, `person` (with `label`, the name shown beside the avatar), `statuses` (chips), `href` | One expense, bill or income in a list; the whole row is a link |
| `SummaryTiles` | `income`, `expenses`, `left` (agorot), `labels`, `expensesNote`, `estimatesMark` | The month at a glance; without `expenses`, two tiles side by side (the summary card has them, spec 012); a negative "what's left" keeps its sign, in the danger colour |
| `NavDrawer` | `open`, `onOpenChange`, `title`, `closeLabel`, children (a `NavList`) | The navigation on phones (spec 006): from the start edge, at most 85% and 320 px wide. Focus starts on the current item and returns to the opener; Escape, a tap outside, the close button, a swipe of a third of its width and the back gesture close it; no slide with reduced motion |
| `NavList` | `label` (the landmark's name), `items` (`id`, `label`, `icon` by name, `href`, `group`, `current`, `size` (large / small, in the new look), `count`), `houseName`, `houseEmoji`, `signOut` (`label`, `action`), `quickAdd`, `bell` | The navigation's content: logo and house, the parts of the app, the house's items, sign-out. Marks a tapped item at once and shows a spinner while it loads (`useLinkStatus`) |
| `SideNav` | `NavList`'s props, `placement` (fixed / inline, for the gallery) | The navigation on computers: a 256 px column on the start edge from 1024 px |
| `TopBar` | `title` (the screen's h1), `back` (`href`, `label`), `sticky` | The bar at the top of a framed screen; the menu button appears under 1024 px inside a `NavMenuProvider` (`label`, `onOpen`, `end`: the notification bell, at the bar's end under 1024 px) |
| `QuickAddButton` | `kinds` (`id`, `label`, `addLabel`, `href`), `label`, `variant` (floating / labelled) | "+": nothing with no kinds, a link with one, a menu with several. The floating one is a round button (56 px; 64 px in the new look) at the bottom end corner under 1024 px, hidden while a text field has focus |
| `SectionTabs` | `label`, `items` (`label`, `href`, `current`) | A part's sections (money's month, bills…): links on one line that scroll sideways when they don't fit, the current one scrolled into view, a fade where there's more |
| `PageBody` | `as` (main / div, for the gallery) | A framed screen's content: at most 1200 px, centred; room at the bottom for the floating "+" under 1024 px |
| `Columns` | `main`, `aside`, `asideFirstOnPhones` | A list and its summary: stacked on phones, 2 : 1 side by side from 1024 px |
| `FormWidth` | children | Forms at most 640 px wide |
| `CenteredCard` | `logo`, `as`, `width` | Visitors' screens and guided setup: one column; from 1024 px a centred card, at most 480 px (`width="reading"`: 672 px, for privacy and terms), with the logo |
| `HomiLogo` | none | The mark and wordmark in the accent colour, named "Homi" |
| `memberLabels(members)` | `{ id, displayName }[]` of one house's current members | `Map<id, label>`: the first word of each name, or the full name when another member has the same first word (letter case ignored) |
| `DateInput`, `TimeInput` | house time zone, day/month/year | Dates |
| `Select` | `label`, `options` (`value`, `label`; "" for none), `defaultValue`, `name`, `hint`, `error` | A choice from a list (who paid, the payment method), on the phone's own picker |
| `SegmentedControl` | `legend`, `options` (two or three: `value`, `label`), `value`, `onChange`, `name` | Must / nice-to-have, "just this one" / "from now on"; radio buttons, the chosen one filled with the accent |
| `BottomSheet` | `open`, `title`, `closeLabel` | Quick add and pickers on phones |
| `Dialog` | `title`, `confirmLabel`, `tone` | Confirmations (strong confirm for deleting a house) |
| `Tabs` | `items` | Views inside a section |
| `EmptyState` | `icon`, `title`, `description`, `action` | First-use screens |
| `Toast` | `toast({ message, tone, action })`, `action` (`label`, `onPress(toastId)`, `pendingLabel`); `updateToast(id, changes)` | Feedback after actions. With a `pendingLabel` ("Undoing…"), pressing the action keeps the toast open with no timer until `onPress` shows the outcome with `updateToast` (spec 006, AC-3.2) |
| `ProgressBar` | `label`, `value`, `max`, `estimate` (hatched), `tone` (`normal` / `warning` / `over`), `labels` | A budget: fills from the start edge; past 100% it's full and says "Over budget by ₪…" in words |
| `ShareBar` | `label`, two `parts` (`label`, `amount`, `color`), `labels` | Must and nice-to-have: one bar in two (green and red unless told), each part's amount and share in words under it |
| `ChartTable` | `caption`, `columns`, `rows` (amounts, text, or empty), `estimatedLabel` | The visually hidden table with a chart's numbers (every chart draws one) |
| `PieChart` | `label`, `slices` (`key`, `label`, `amount`, `estimate`, `color`, `href`), `labels` | Spending by category: the pie, then a row per slice (name, amount, share), each a link when it has one |
| `TrendChart` | `label`, `months` (oldest first: `key`, `label`, `fullLabel`, `href`, and `totals` or `value` and `reference`; null for no data), `mode` (`income-expenses` or `single`), `labels` | The 12-month trend, the year, a category's or tag's months; the legend gives the last month's amounts |
| `ComparisonBars` | `label`, `rows` (`key`, `label`, `change`, `percent` or "new", `href`), `labels` | "Compared with": up in the warning colour towards the end edge, down in blue towards the start edge, always with the sign |

**Charts (spec 009, research R6).** Our own SVG and CSS, no chart library (decision #90). They only draw what they're given; the money rules stay in the finance module. Colours are the category colours (the twelve member colours) and the status tokens, through `chartColor`. Every estimated or expected amount is drawn with the one hatch in `src/ui/hatch.ts`: thin diagonal stripes in the part's colour over a faint tint of it, as a CSS background on bars and the same stripes as an SVG `<pattern>` in charts. The drawn chart is hidden from screen readers; its `ChartTable` says the same numbers. Bars fill from the start edge, so from the right in Hebrew.

**Which screen uses which frame piece (spec 006, T004).**

| Screens | Pieces |
| --- | --- |
| Today (`/`) | `TopBar`, `PageBody`, `Columns`: the house card in the main column, the setup checklist beside it |
| Members (`/members`) | `TopBar`, `PageBody`, `MemberRow` with `memberLabels`: first names, full name on the avatar |
| Profile, house settings, add a kid, a member (`/members/[id]`) | `TopBar` (Back inside Members), `PageBody`, `FormWidth` |
| Money (`/money/…`) | `MoneyScreen` in the money folder: `TopBar` (menu on a section's own screen, Back inside it), `PageBody`, `SectionTabs` (month, bills, income, tags, settings). The month, bills and a tag add `Columns` (totals beside the list; on phones the month's totals come first); forms (an expense, a bill, income, a refund, a category) add `FormWidth`; `MoneyRow` with `memberLabels` |
| Shopping (`/shopping`, `/shopping/lists/[id]`) | `TopBar` (menu on Shopping, Back on a list), `PageBody`; the lists as `Card`s; a list's groups as sections with `ShoppingItemRow` (list mode), the add field a `SuggestingTextArea`, an item in a `BottomSheet`, "Undo" and "Not saved" as toasts |
| Guided setup, sign-in, joining, `/new-house`, `/no-house`, the homepage | `CenteredCard`, which is narrower than `FormWidth` already, so setup's forms need no `FormWidth` |
| Privacy, terms | `CenteredCard` with `width="reading"` |

**Overlays (T033).** `BottomSheet`, `Dialog` and `toast()` share these rules:

- **Direction.** Each gets the page's direction (`dir`) from Radix's direction provider, because it's drawn outside the page. A sheet rises from the bottom and a dialog grows in the middle, the same in both languages; the sheet's title sits at the start and its close button at the end; toasts swipe away towards the end side.
- **Focus.** Keyboard focus stays inside an open sheet or dialog, Escape closes it, and focus goes back to whatever opened it (`src/ui/return-focus.ts`; Radix only does this for its own trigger buttons). A dialog starts on Cancel and doesn't close on a tap outside.
- **Motion.** The enter and leave animations are keyframes in `src/app/globals.css`, only with `motion-safe`.
- **Toasts.** `toast()` can be called from any client code; the `Toaster` in the root layout draws at most 3 at the bottom of the screen. A toast stays 5 seconds, or 8 with a button such as "Undo", and pauses while touched or focused. Problems (warning, danger) are announced straight away, other news politely. The Toaster draws nothing on the server, so no Radix inline styles reach the page's HTML.
- **Content Security Policy.** While a sheet or dialog is open, Radix adds a small `<style>` tag that stops the page behind from scrolling. `src/ui/style-nonce.ts` gives it the page's nonce, read from the page's own signed scripts (decision #45).

## Gallery for manual review

`/dev/ui` shows every component in every variant, size and state, in Hebrew and English, light and dark, and in either look or today's design with each of its six accent palettes. It's available locally and on preview links, never in production. A pull request that adds or changes a component is reviewed there.

- **Switches.** Buttons at the top reload the page with the choice in its address, for example `/dev/ui?lang=en&theme=dark&look=night` or `/dev/ui?look=current&palette=rose`; the root layout applies it to `<html>`, so overlays and toasts follow too (decision #47). Without them the gallery uses the visitor's own settings (Hebrew, the device's theme and Ocean when signed out). It works without signing in.
- **Layout.** `src/app/dev/ui/page.tsx` holds the switches (`GallerySwitches.tsx`) and one file per component in `sections/`, each a `GallerySection` with captioned rows of examples. The sample people in `sections/sample-people.ts` are made up.
- **Tests** (`tests/e2e/gallery.spec.ts`, on both phones in both languages): every component and state is there (AC-3.1); headings start at the start edge, directional icons flip, nothing is cut, overlaps or sticks out sideways (AC-3.2); dark and light pass axe's contrast check (AC-3.3); a palette changes the accent elements and no other colour on the page (AC-3.4); axe finds nothing, also with a sheet or dialog open, every control is at least 44 × 44, and Tab reaches each one with a focus ring (AC-3.6). `tests/e2e/look/` checks the new look in the gallery, whichever design the project runs in: both looks, light and dark, pass axe, and rows, buttons, messages and tap targets look as they should (spec 012). `tests/e2e/production/gallery.spec.ts` checks it's "page not found" in production (AC-3.5). `tests/e2e/money-components.spec.ts` uses the spec 003 money components: typing amounts, arrow keys in the category grid and the segmented control, the month in the address, suggesting and creating in the combobox, and amounts' signs and direction. `tests/e2e/pickers.spec.ts` uses the spec 002 pickers: a big picture is shrunk under 300 KB, a file that isn't a picture says so, arrow keys move between colours, and a typed emoji is checked.

## Rules

1. Screens import UI only from `@/ui`.
2. No colour, spacing or font values in screens; tokens and component props only.
3. Every interactive component is usable by keyboard and has an accessible label.
4. Tap targets are at least 44×44 px.
5. A new component or variant is added with its gallery entry in the same pull request.
