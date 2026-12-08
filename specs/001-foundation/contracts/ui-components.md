# Contract: UI components (first set)

The public API of `@/ui` in this spec. Screens import only these. Design rules and tokens: [docs/architecture/ui-components.md](../../../docs/architecture/ui-components.md).

| Component | Props (all typed) | States shown in the gallery |
| --- | --- | --- |
| `Text` | `variant`: display, title, subtitle, body, caption, label · `tone`: default, muted, danger, success, accent · `weight`: regular, medium, bold · `as`: element · `truncate` · `userText` (typed text keeps its own direction) | Every variant × tone; long text truncation; mixed Hebrew/English/number |
| `Button` | `variant`: primary, secondary, ghost, danger · `size`: sm, md, lg · `loading` · `disabled` · `icon` (start) · `fullWidth` · `href` (a link that looks like a button; added in T021) | Every variant × size; loading; disabled; with icon |
| `IconButton` | `icon` · `label` (required) · `variant`: primary, secondary, ghost · `size` | Variants; directional icon flipping in RTL |
| `Chip` | `tone`: neutral, accent, success, warning, danger · or `memberColor` (1–12) · `icon` · `selected` · `onRemove` | Tones; 12 member colours; selected; removable |
| `Avatar` | `name` · `photoUrl` · `color` (1–12) · `size`: sm, md, lg · `AvatarStack` with `max` | Photo; initials on each colour; stack with overflow "+2" |
| `Card` | `padding`: sm, md, lg · `onPress` (makes it a button) · `as` | Static; pressable with focus ring |
| `Input` | `label` · `hint` · `error` · `type` · `disabled` · `startAdornment` / `endAdornment` | Empty; filled; error; disabled; Hebrew and English labels |
| `Checkbox` | `checked` · `onCheckedChange` · `label` (required, visible; tapping it toggles) · `size`: md (44 × 44 tap area), lg (56 × 56, for shopping mode) · `disabled` · `name` (forms; added in T032) | Unchecked; checked; large; disabled |
| `BottomSheet` | `open` · `onOpenChange` · `title` · `closeLabel` (the close button's name for screen readers; added in T033) · `children` | Open with content; keyboard focus trapped; direction-correct slide |
| `Dialog` | `open` · `onOpenChange` (added in T033) · `title` · `description` · `confirmLabel` · `cancelLabel` · `tone`: default, danger · `onConfirm` | Default; danger confirmation |
| `Toast` | `toast({ message, tone, action? })` · `tone`: neutral, success, warning, danger · `action`: `{ label, onPress }` · drawn by `Toaster` (`label`, `regionLabel`), placed once in the root layout (T033) | Each tone; with "Undo" action |
| `EmptyState` | `icon` · `title` · `description` (what to do first) · `action` (usually one `Button`) | With and without action |

**Rules (tested)**

- Every interactive component has an accessible name and passes the axe accessibility checks in the gallery end-to-end test.
- Tap targets are at least 44 × 44 CSS pixels (checked by the end-to-end test).
- No component uses physical directions (lint rule); portals receive `dir`.
- Overlays (T033): keyboard focus stays inside an open sheet or dialog and goes back to what opened it when it closes; Escape closes it. A sheet also closes on a tap outside; a dialog doesn't (it needs an answer) and starts on Cancel. A toast stays 5 seconds, or 8 with a button, pausing while touched or focused, and swipes away towards the end side.
- Accent colour applies only to: primary buttons, selected chips and checkboxes, focus rings, accent text tone.
