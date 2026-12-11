# Contract: new and changed `@/ui` pieces

Each new piece is exported from `src/ui/index.ts`, shown in the `/dev/ui` gallery in both languages and themes, and listed in [ui-components.md](../../../docs/architecture/ui-components.md) (T002). Every interactive part is at least 44 × 44 and has a visible focus ring. Layout uses start and end only.

## New

| Piece | Props | Behaviour |
| --- | --- | --- |
| `NavDrawer` | `open`, `onOpenChange`, `title` (for screen readers), `closeLabel`, `children` | From the start edge, at most 85% wide and at most 320 px, over a dimmed screen. Radix: focus stays inside, starting on the current item; Escape and a tap outside close it; focus returns to the menu button. Our own: swipe towards the edge (more than a third of its width) closes it; the phone's back gesture closes it (one history entry while open); appears without sliding under reduced motion (R3). |
| `NavList` | `label` (the landmark's name), `items` (`id`, `label`, `icon` (a name from `navIcons`), `href`, `group`, `current`), `houseName`, `houseEmoji`, `signOut` (`label`, `action`), `quickAdd` | The logo, the house, the items in groups with dividers, then sign-out. Used inside `NavDrawer` and `SideNav`. Marks the current item, and a tapped item at once (`useLinkStatus`, R10). Inside the drawer it tells the drawer about a choice (a context), so the drawer closes; the chosen screen replaces the drawer's history entry. |
| `SideNav` | same as `NavList`, plus `quickAdd` (a node) | From 1024 px: a fixed column on the start edge, full height, 256 px wide, with "+" under the house's name. Hidden below 1024 px. A `nav` landmark named "Main navigation". |
| `TopBar` | `title`, `back` (`href`, `label`), `sticky` | Sticky at the top. Under 1024 px: the menu button (or Back) at the start, then the title, cut with "…". From 1024 px: no menu button, just Back (if any) and the title. The menu button comes from `NavMenuProvider` (`label`, `onOpen`), which the frame wraps around its screens: pages are drawn on the server and can't pass a function. |
| `QuickAddButton` | `kinds` (`id`, `label`, `addLabel`, `href`), `label` (for a choice: "Add"), `variant` (floating / labelled) | No kinds: renders nothing. Under 1024 px: a round 56 px button fixed at the bottom end corner, above the safe area. It hides while a text field has focus (the keyboard is open). From 1024 px it's drawn in `SideNav` as a labelled button instead. One kind: a link. Several: a small menu. |
| `SectionTabs` | `label` (for screen readers), `items` (`label`, `href`, `current`) | A `nav` of links with the current one `aria-current="page"`. It never wraps. Under 1024 px it scrolls sideways: the current one is scrolled into view, and a fade marks the edge where there's more. From 1024 px every item shows (R8). |
| `PageBody` | `children`, `as` (main / div, for the gallery) | The content area: up to 1200 px, centred in the space beside the sidebar, with the page's padding. Below the top bar. Leaves room at the bottom for the floating "+" under 1024 px (spec AC-1.7). |
| `Columns` | `main`, `aside`, `asideFirstOnPhones` (default `false`) | Stacked under 1024 px; side by side from 1024 px, main 2/3 and aside 1/3 on the end side, aligned to the top. |
| `FormWidth` | `children` | At most 640 px wide, at the start of the content area. |
| `CenteredCard` | `children`, `logo` (default `true`), `as` (main / div, for the gallery), `width` (`form` default / `reading`) | One column at every width. From 1024 px: centred, at most 480 px (672 px with `width="reading"`, for privacy and terms), on a card with the logo above. Visitors' screens and guided setup (spec AC-2.6). |
| `HomiLogo` | none | The mark and the Latin wordmark in the accent colour, named "Homi" for screen readers. |
| `memberLabels(members)` | `members`: `{ id, displayName }[]` (current members of one house) | Returns `Map<id, label>`: the first word of the name, or the full name when another member has the same first word, compared without letter case (R9). |

## Changed

| Piece | Change |
| --- | --- |
| `Avatar` | A `title` with the full name (hover on computers). A long press (500 ms) with a finger shows the full name in a small bubble above it until the finger lifts (spec AC-4.2). Screen readers already hear the full name. |
| `MemberRow` | Shows its `label` (from `memberLabels`) next to the avatar, cut with "…" before anything else in the row is. |
| `Toast` / `toast-store` | `updateToast(id, changes)` changes a shown toast's message, tone, action and pending state. The action is our own button inside the toast (Radix's action always closes it). `toast({ action: { label, pendingLabel, onPress } })`: with a `pendingLabel`, pressing it keeps the toast open showing that label with no timer while `onPress(toastId)` runs; `onPress` then shows the outcome with `updateToast`, which closes after the usual time (R10). Without one, pressing closes the toast as before. |
| `primitives/sheet.tsx` | Gains `side: "start"` (from the start edge, full height) next to its bottom side. |
| Money's `MoneyRow` (in #82, T007) | Shows the payer's label next to the avatar, like `MemberRow`. |
