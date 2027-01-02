# Data model: Import past months from Google Sheets

One migration, `0050_import.sql` (or the next free number). Everything is in `finance`; the `google` schema doesn't change. All three new tables are ordinary household tables (`platform.enable_household_table`): house isolation, audit, soft delete, composite keys on `(house_id, id)`. The standard columns aren't repeated below.

## finance.imports

One completed import (AC-5.1).

| Column | Type | Rule |
| --- | --- | --- |
| id | uuid | Made by the page, so sending twice adds nothing (R6) |
| google_file_id | text | `^[A-Za-z0-9_-]{20,100}$`; to tell which spreadsheet it came from, if two have the same name |
| spreadsheet_name | text | 1–200 characters |
| month | finance.month | The one month the adult chose. Not unique: a month can be imported in parts, or again |
| expense_count, income_count | integer | ≥ 0, together 1–1,000 |

- Who and when: `created_by`, `created_at`.
- **Undone:** `deleted_at`, `deleted_by`. The list still shows it, marked as undone.

## finance.import_layouts

What a table was (AC-6.1).

| Column | Type | Rule |
| --- | --- | --- |
| titles | text | The table's column titles, normalised and joined; 1–2,000 characters. Unique per house among live rows |
| kind | text | `expenses`, `income`, `skip` |
| columns | jsonb | For each of `date`, `amount`, `category`, `description`, `must`, `label`: the column's position, or absent. Checked with Zod when written and read |

A table without titles isn't remembered.

## finance.import_matches

What an old name became (AC-6.2).

| Column | Type | Rule |
| --- | --- | --- |
| kind | text | `category`, `must`, `income` |
| old_name | text | Normalised, lower case, 0–200 characters; empty means "No category". Unique per house and kind among live rows |
| skip | boolean | "Don't import", or an income line that wasn't ticked |
| category_id | uuid, null | For `category`, unless skipped. Key to `finance.categories` |
| is_must | boolean, null | For `must` |
| member_id | uuid, null | For `income`. Null and not skipped: the household's. Key to `identity.members` |

A check allows only the columns that fit the kind.

## Changed tables

| Table | Change |
| --- | --- |
| finance.expenses | `source` also allows `import`; `source_id` is then the import's id. New index on `(house_id, source_id)` for imports |
| finance.income_entries | New `import_id uuid null`, key to `finance.imports`, allowed only when `source = 'one_off'`; partial index |
| platform.release_switches | New row `import`, off |

Nothing existing is rewritten, and the running app keeps working during the deploy: old code never writes the new values, and nothing can be imported until the code is live and the switch is on.

## Rules when saving

1. The caller is an active adult or admin of the house; so is the payer, and each income's member, unless it's the household's.
2. The month is before the current one and within the last 120 months, in the house's time zone. Every row is in it: a row has only a day, which must exist in that month.
3. Every category is the house's and not deleted (locked until the commit). A missing one is refused by name, and nothing is saved.
4. Amounts are whole agorot, 1 to 999,999,999. Descriptions are at most 200 characters.
5. Each expense gets one month row. No tags, store, payment method or "for whom".

## States

`imported → undone`. There's no way back: import again (AC-5.4).

The review's decisions (AC-3.10) aren't stored: they live in the page until Import, like the rest of the matching. Nothing here refers to writing to the spreadsheet, because nothing does.

## Erasure

Not built here. The account-erasure runbook gets this line: the procedure must delete for good the `income` matches that point to the person, with their audit entries.
