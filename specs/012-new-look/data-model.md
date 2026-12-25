# Data model: A new look for Homi

One migration, `00NN_house_look.sql`, in task T012 ([research R4, R9](research.md)). Nothing else is stored: summary cards are worked out when a screen opens.

## `identity.houses`

| Column | Type | Rules |
| --- | --- | --- |
| `look` (new) | text, not null, default `'ocean'` | `'ocean'` or `'night'` |
| `accent_palette` | unchanged | Kept until T016, so turning the switch off brings it back (AC-6.3) |

- **Who may change it:** `grant update (look)` to signed-in people. The existing house rules decide the rest: only adults of that house (AC-2.5).
- **Audit:** the table's existing trigger records the change.
- **Existing houses:** the default puts every one on Ocean (AC-2.4).

## `identity.create_house`

A second version with `house_look text` after `house_accent_palette`; otherwise the same checks and the same result. The five-argument version stays until T016.

## `platform.release_switches`

- A new row, `look`, off.
- **Visitors:** `grant select (feature, enabled_in_production)` to `anon`, with a policy that shows only the row `look`. They still can't see any other feature's switch, or any other table.

## In the code (T013)

- `lookSchema = z.enum(["ocean", "night"])` in identity's schemas; a unit test keeps it equal to `src/ui/looks.ts`, as for palettes.
- `createHouseSchema` and `updateHouseSchema` gain an optional `look`. `CurrentMember.house` gains `look`.
- A value Homi doesn't know is shown as Ocean (spec, edge cases).

## Removed in T015 and T016

`accent_palette`, the five-argument `create_house`, the `look` row and the visitors' rule. The code stops using them in T015, and the migration that drops them comes in the next pull request, T016, for the same reason as in R4.
