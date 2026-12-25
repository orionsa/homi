# Contract: new and changed `@/ui` pieces

Every piece is exported from `src/ui/index.ts`, shown in the gallery in both looks, modes and languages, and listed in [ui-components.md](../../../docs/architecture/ui-components.md). Start and end only. Props of existing components don't change unless listed here.

## New

| Piece | Props | Behaviour |
| --- | --- | --- |
| `SummaryCard` | `value`, `unit` ("min", "days", smaller after the number), `label`, `sentence`, `title`, `more` (a count, "+1" beside the title), `details` (short texts), `chip`, `bars` (a node), `people`, `href` | The coloured card. With `href`, the whole card is one link named by `sentence`. Without, `sentence` is text for screen readers only. What's drawn is hidden from them. The number shrinks as it gets longer and never wraps. |
| `SummaryBars` | `kind: "timeline"`: `slots`, `nowIndex`, `startLabel`, `endLabel`; `kind: "columns"`: `columns` (`letter`, `count`, `current`); `kind: "share"`: `of`, `filled`, `hatched` (`shareBars` works them out from the amounts) | Decorative. In Hebrew they run from the right, like the text. No movement. |
| `HeroPanel` | `children` | The same colour as a panel around a `PeriodSwitcher` or an `AmountInput`, which take their colours from it. |
| `ListSection`, `SectionTitle` | `title` or `label`, `id`, `titleSize`, `gap`, `lineAbove`, `loose`, `testId`; `id`, `size` | A list with its heading: one card in the new look, plain on the page in today's design. `loose` when the rows are cards themselves. |
| `RowEmoji` | `emoji` | The emoji at a row's start, on a soft fill in the new look. |
| `TotalRow` | `label`, `amount` | The total under a list of amounts; under a line in today's design. |
| `LookPicker` | `PalettePicker`'s, with `looks` | Two choices, each a small drawing in its own colours with its name. Native radio buttons, like `PalettePicker`. |
| `DesignProvider`, `useDesign()` | `design` | What `getDesign()` decided, for browser components. |

## Changed, in the new look only

| Piece | Change |
| --- | --- |
| `Card` | No outline, 28 px corners |
| `Button`, `IconButton` | Main: solid `accent`. Secondary: a quiet fill (`muted`), no outline. Ghost and danger as today. Fully rounded. |
| `Input`, `TextArea`, `Select`, `Combobox`, `AmountInput` | 16 px corners; the outline stays, since it marks the field (3:1) |
| `Chip`, `SegmentedControl`, `SectionTabs` | Filled chips; the current one solid. `SectionTabs` keeps every section in one scrolling row with its full name (AC-5.4). |
| Rows (`TaskRow`, `EventRow`, `DocumentRow`, `MoneyRow`, `MemberRow`, `ShoppingItemRow`, `NotificationRow`, `FileRow`) | Space in place of lines, a soft fill behind icons and emoji; the same facts and links |
| `Dialog`, `BottomSheet`, `Toast` | 28 px corners, no outline |
| `NavDrawer`, `NavList`, `SideNav` | The panel is `hero`. Today, Tasks, Money and Shopping are large and the rest smaller, in today's order (`NavEntry` gains `size`). |
| `QuickAddButton` | `bright`, 64 px on phones |
| `TopBar` | On the page's background, with no line under it |
| `CalendarWeek`, `CalendarMonth` | New corners and spacing; the same content |
| Charts | Colours and corners (research R8) |
| `SummaryTiles` | `expenses` becomes optional: the two remaining tiles sit side by side |
| `Avatar` | `ring` on a summary card |
| `HomiLogo`, `Loader` | Take `accent`, as today |

## Moved onto shared pieces

These files style cards or lines themselves today, and stop: `TodayWaiting.tsx`, `tasks/page.tsx`, `shopping/trips/[id]/page.tsx`, `profile/ChoiceButton.tsx`, `BudgetsList.tsx`, `notifications/page.tsx`, `ShopView.tsx`, `dashboard/Stores.tsx`. A small `RowList` in `@/ui` draws the gap or the line for them, and `ListSection` the card and its heading. A row with a solid button of its own is a card of its own (`RowList` with `cards`), so no card has two (AC-4.1).
