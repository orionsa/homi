# Data model: App shell, navigation and desktop layout

**Nothing new is stored.** No migration, no table, no column. The frame reads what already exists:

- `platform.release_switches`: which parts of the app are listed (spec AC-1.3);
- the house's name and emoji, and the members' display names, through `identity`'s existing public functions.

## In-memory shapes

These live in the app layer and are checked by unit tests. Details are in [contracts/navigation.md](contracts/navigation.md).

### NavItem

One line in the drawer and the sidebar.

| Field | Meaning |
| --- | --- |
| `id` | `today`, `tasks`, `money`, `shopping`, `events`, `documents`, `houseSettings`, `members`, `profile` |
| `group` | `parts` (the parts of the app) or `house` (the house's items). Sign-out is drawn after both, apart from the list |
| `labelKey` | its message key in `messages/*.json` (`navigation.<id>`) |
| `icon` | a lucide icon from `@/ui` |
| `href` | its main screen's address |
| `feature` | the release switch it needs (`finance`, `houses`, …), or none |
| `matches` | which addresses count as inside it, for marking it current (for example every `/money/...` for Money) |

**Rules:**

- The order of the list is the order on screen.
- An item is shown when its screen exists and its switch allows it.
- Exactly one item is current: the one with the longest `matches` prefix of the address.

### QuickAddKind

One kind of thing "+" can add.

| Field | Meaning |
| --- | --- |
| `id` | `expense` now; `task`, `event`, `shoppingItem` later |
| `labelKey` | its message key |
| `href` | its quick-add screen |
| `feature` | its release switch |

**Rules:**

- No kinds shown: no "+".
- One kind: "+" goes straight to it.
- Several: "+" first asks which one.

### MemberLabel

The text next to an avatar (spec AC-4.1), from `memberLabels(members)`:

- the first word of the display name;
- the full display name when another current member of the house has the same first word.

Words are split on spaces after trimming. A one-word name is its own first word. Comparison ignores letter case.
