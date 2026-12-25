# Contract: the look

## Which design shows

`getDesign()` (`src/lib/look.ts`), once per request. The first rule that fits wins:

| # | When | Design |
| --- | --- | --- |
| 1 | The gallery's address asks for one (not in production) | That one |
| 2 | The cookie `homi-design=current` (not in production) | Today's |
| 3 | The `look` switch is off | Today's, with the house's accent colour |
| 4 | Signed in, with a house | The house's look; Ocean when the value is unknown |
| 5 | Everyone else | Ocean |

Signed out, in production, the switch is read on its own, once per request, in a visitor transaction (T013).

If the switch can't be read, the design is today's, in the default colour. (The house can't be read then either, so most pages show their error page.)

On `<html>`: the mode's class (`system`, `light`, `dark`) as before; `data-look` only for a look; `data-palette` for today's design (the house forms set whichever of the two the page has, while a colour or a look is being chosen). Browser components ask `useDesign()`.

## The gallery

`/dev/ui?lang=en&theme=dark&look=night`. `look` is `ocean`, `night` or `current`; `palette` counts only with `current`. The page also has two links: "Show today's design on this preview" (sets the cookie) and "Show the new look" (clears it).

## Colours

Light / dark. The plan's values; the owner approves them in the gallery (T001).

| Token | Ocean | Night blue |
| --- | --- | --- |
| `background` | `#edf3f5` / `#06131a` | `#efeff6` / `#0b0c1a` |
| `foreground` | `#0a2230` / `#eef6f9` | `#15162b` / `#f3f3fa` |
| `card` | `#ffffff` / `#0f222c` | `#ffffff` / `#171930` |
| `muted` | `#dfe9ed` / `#1a323e` | `#e2e2ee` / `#252849` |
| `muted-foreground` | `#4c6470` / `#9db7c3` | `#56587a` / `#aeb0d0` |
| `border` | `#d3e0e5` / `#1f3642` | `#d8d8e7` / `#2a2d50` |
| `input` | `#647b87` / `#6b8895` | `#6f7194` / `#7c7fa8` |
| `accent` | `#0a4e6b` / `#7cf2dc` | `#23255a` / `#ffb08a` |
| `accent-foreground` | `#ffffff` / `#06131a` | `#ffffff` / `#0b0c1a` |
| `hero` | `#0a4e6b` / `#0d5a7a` | `#23255a` / `#2d3075` |
| `hero-foreground` | `#ffffff` | `#ffffff` |
| `hero-muted` | `#cbe4ee` | `#d0d1ee` |
| `hero-bar` | `#3c7690` / `#3f84a2` | `#5b5e9c` / `#5a5ea6` |
| `hero-soft` | `#195a76` / `#1c6786` | `#34366e` / `#3a3e84` |
| `bright` | `#7cf2dc` | `#ffb08a` |
| `bright-foreground` | `#0a2230` / `#06131a` | `#15162b` / `#0b0c1a` |
| `success` | `#166534` / `#4ade80` | the same |
| `warning` | `#92400e` / `#fbbf24` | the same |
| `danger` | `#b91c1c` / `#f87171` | `#b91c1c` / `#ff7f93` |
| `info` | `#1d4ed8` / `#60a5fa` | the same |

On `hero`, everything takes its colours from one rule, `.on-hero` in `tokens.css`: text is `hero-foreground` or `hero-muted`, a quiet fill is `hero-soft`, and what's `accent` elsewhere is `bright`. Red isn't readable on it, so a warning sits on a light chip: `#b91c1c` on `hero-foreground`, in both modes.

Text on a status colour is white in light mode and the look's `background` in dark mode. Member and category colours don't change.

`bright` is never text on a light card, where it's unreadable (1.35:1): there it's only a fill behind `bright-foreground`, or it sits on `hero`.

## Shape and type

| | Today | New look |
| --- | --- | --- |
| Corners `sm` / `md` / `lg` / `xl` | 6 / 8 / 12 / 16 px | 8 / 12 / 16 / 28 px |
| Cards | Outlined | No outline, on a tinted page |
| Rows in a list | Lines between | 12 px between |
| Typeface | Noto Sans, Noto Sans Hebrew | Google Sans |
| Big number (`text-summary`) | none | 64 px, down to 36 px as it gets longer |
| Other sizes | | unchanged |

## Checked automatically

- Text 4.5:1 on every surface it's used on: `background`, `card`, `muted`, `hero` and `hero-soft` (`hero-foreground`, `hero-muted` and `bright`), and on `accent`, `bright` and each status colour.
- 3:1: `input` on the page and on cards; `bright` on `hero` and on `hero-bar`; every member's bar colour on `hero`.
- In both looks and both modes, from `tokens.css` itself (`src/ui/contrast.test.ts`).
