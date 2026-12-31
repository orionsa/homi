# Data model: Add many shopping items at once

**No table, column or migration changes.** It uses spec 005's [`trip_items` and `regular_items`](../005-shopping/data-model.md) and their rules.

## A line (not stored)

| Field | Rule |
| --- | --- |
| name | 1–60 characters, spaces tidied (`itemNameSchema`) |
| quantity | none, or a whole number from 1 to 999, stored as text like any quantity |

At most 100 lines that aren't empty per add. How a line is read: [research R2](research.md#r2-reading-a-line).

## What an added line stores

| `trip_items` column | New item | Item already on the trip |
| --- | --- | --- |
| `name` | the regular item's spelling, else as typed | unchanged |
| `group_key` | [research R4](research.md#r4-remembering-a-group) | unchanged |
| `quantity` | the line's, else the regular item's default, else none | the line's, if it has one |
| `is_not_must`, `regular_item_id` | from the list's regular item of that name, else false and none | unchanged |
| `note`, `checked_at`, `checked_by` | none | unchanged |

## A group given to an item

`updateItem` with a group other than "Other" also sets `regular_items.group_key` where the list, the house and `name_key` match, the regular item isn't removed and its group is "Other". Same transaction; the audit log records both.
