# UI component library

Every screen is built from one shared library in `src/ui/`. Screens never restyle a primitive; if a variant is missing, it's added to the library. Product-side look and feel is in [ui-ux.md](../product/ui-ux.md).

## Change log

- 2026-11-30: First version.

## Foundation

- **Tailwind CSS** for styling, using logical properties only (`ms-`/`me-`, `ps-`/`pe-`, `start`/`end`), so every component works in Hebrew (RTL) and English (LTR) without changes.
- **shadcn/ui** as the starting point for interactive components. Its components are copied into the repository and built on Radix primitives, which handle keyboard use, focus and screen readers. We own and can read every line.
- **Our wrappers** in `src/ui/` define the API screens actually use: a small set of components with typed `variant`, `size` and `tone` props. Screens import from `@/ui`, never from shadcn files directly.
- **Icons:** Lucide. Directional icons (arrows, chevrons) flip automatically in RTL.
- RTL support in the chosen shadcn version is verified when the library is set up; anything missing is fixed in our wrapper.

## Design tokens

All colours, radii, spacing and type sizes are CSS variables, so themes change without touching components.

| Token group | Examples | Source |
| --- | --- | --- |
| Surface and text | `--background`, `--foreground`, `--muted`, `--border` | Light and dark sets |
| House accent | `--accent`, `--accent-foreground` | The house's chosen palette (ready-made palettes that pass contrast checks in both modes) |
| Member colours | `--member-1` … `--member-12` | A fixed palette; each member picks one |
| Status | `--success`, `--warning`, `--danger`, `--info` | Fixed |
| Type scale | `display`, `title`, `subtitle`, `body`, `caption`, `label` | Fixed sizes and line heights, tuned for Hebrew |

Dark mode follows the phone by default, or the member's choice.

## Components (first set)

| Component | Key props | Used for |
| --- | --- | --- |
| `Text` | `variant` (display / title / subtitle / body / caption / label), `tone` (default / muted / danger / success / accent), `weight`, `as` | All text; no raw `<p>`/`<h1>` styling in screens |
| `Button` | `variant` (primary / secondary / ghost / danger), `size` (sm / md / lg), `loading`, `icon` | Actions |
| `IconButton` | `icon`, `label` (required, for screen readers), `variant`, `size` | Icon-only actions |
| `Chip` | `tone` or `memberColor`, `icon`, `onRemove` | Statuses, member tags, filters, categories |
| `Avatar` | `member` (photo or initials on member colour), `size`, `stack` | People everywhere |
| `Card` | `padding`, `onPress` | Today screen blocks, list items |
| `ListItem` | `leading`, `title`, `subtitle`, `trailing`, `onPress` | Task, expense and document lists |
| `Table` | `columns`, `rows`, `emptyState` | Finance lists, history (stacks into cards on narrow screens) |
| `Checkbox` | `checked`, `size` (md / lg for shopping mode) | Shopping mode, settings |
| `Input`, `TextArea` | `label`, `hint`, `error` | Forms |
| `AmountInput` | value in agorot, ₪ formatting | Money entry; never handles floats |
| `DateInput`, `TimeInput` | house time zone, day/month/year | Dates |
| `Select`, `SegmentedControl` | `options` | Choices (must / nice-to-have, type) |
| `BottomSheet` | `open`, `title` | Quick add and pickers on phones |
| `Dialog` | `title`, `confirmLabel`, `tone` | Confirmations (strong confirm for deleting a house) |
| `Tabs` | `items` | Views inside a section |
| `EmptyState` | `illustration`, `title`, `action` | First-use screens |
| `Toast` | `tone`, `action` (for example "Undo") | Feedback after actions |
| `ProgressBar` | `value`, `tone`, `estimate` (hatched) | Budgets |

Charts for the finance dashboard are added in milestone 3, with the same tokens.

## Gallery for manual review

`/dev/ui` shows every component in every variant, in Hebrew and English, light and dark. It's available locally and on preview links, never in production. A pull request that adds or changes a component is reviewed there.

## Rules

1. Screens import UI only from `@/ui`.
2. No colour, spacing or font values in screens; tokens and component props only.
3. Every interactive component is usable by keyboard and has an accessible label.
4. Tap targets are at least 44×44 px.
5. A new component or variant is added with its gallery entry in the same pull request.
