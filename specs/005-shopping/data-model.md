# Data model: Shopping lists

The new `shopping` schema, plus small changes to `finance`, `identity`, `platform` and Realtime. Earlier specs' data models still hold ([001](../001-foundation/data-model.md), [002](../002-houses-and-members/data-model.md), [003](../003-money/data-model.md)). Every shopping table is a household table set up with `platform.enable_household_table()`, which gives it:
- house isolation;
- audit columns and the audit log;
- soft delete, with hard delete blocked.

Exact SQL is written in the tasks; this file fixes the fields, rules and states. Reasons are in [research.md](research.md).

**Common to every table below** (not repeated): `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`; a unique constraint on `(house_id, id)` for composite keys inside the house (decision #61).

**Names:** trimmed, inner spaces collapsed, kept as typed. Each has a `name_key` next to it: lowercase, single spaces, a generated column (`lower(name)`; the name already has single spaces). Uniqueness and suggestions use `name_key` (R3). *(As built in T002: a generated column instead of a trigger, the same result with less code.)*

**Money:** amounts are `bigint` agorot, 0 to 999,999,999 (spec 003, R1; 0 allowed here, AC-2.4).

## shopping.lists

| Field | Type | Rule |
| --- | --- | --- |
| `kind` | text | `recurring` or `quick` |
| `is_main` | boolean | true for the Supermarket list only; at most one per house (partial unique index). Can't be deleted: a check refuses `deleted_at` when `is_main` (AC-3.6) |
| `name` | text, null | recurring: 1–40 characters, required, except the main list, where null means "the translated Supermarket name". Quick: 0–40, null shows "Quick list" and the date (AC-4.1). Unique per house by `name_key` among undeleted, unarchived lists |
| `category_id` | uuid, null | a `finance.categories` id; recurring only; null when the house has no Supermarket category (R6) |
| `sort_order` | integer | order of recurring lists; the main list always shows first |
| `archived_at` | timestamptz, null | set when a quick list's trip is finished (R7) |

## shopping.regular_items

| Field | Type | Rule |
| --- | --- | --- |
| `list_id` | uuid | composite key to a recurring list |
| `name` | text | 1–60 characters; unique per list by `name_key` among undeleted rows (AC-3.1) |
| `group_key` | text | one of the 12 group keys (R1) |
| `default_quantity` | text, null | up to 20 characters |
| `is_not_must` | boolean | default false |
| `sort_order` | integer | order inside the group |

## shopping.trips

A trip is a list's current list until it's finished, then an entry in history.

| Field | Type | Rule |
| --- | --- | --- |
| `list_id` | uuid | composite key to `lists` |
| `started_at` | timestamptz | default now |
| `finished_at`, `finished_by` | timestamptz, uuid, null | set together, once |
| `store_id` | uuid, null | a `finance.stores` id; set when finished |
| `category_id` | uuid, null | the category used for its expenses (the list's, or the one chosen for a quick list) |
| `must_amount`, `not_must_amount` | bigint, null | as typed at finish; both set when finished |
| `must_expense_id`, `not_must_expense_id` | uuid, null | the expenses created (null for an amount of 0) |
| `going_by`, `going_since` | uuid, timestamptz, null | "I'm going shopping" (R8); set together; cleared on finish |

**Rules:**
- At most one unfinished, undeleted trip per list (partial unique index on `list_id where finished_at is null and deleted_at is null`, FR-003).
- A finished trip can't be changed again: a trigger refuses updates to the finish fields once `finished_at` is set (AC-2.9).
- `finished_at`, `finished_by`, `store_id` and both amounts are all null or all set.

**States:** current (`finished_at` null) → finished. A current trip of a quick list can be deleted and restored with its list.

## shopping.trip_items

| Field | Type | Rule |
| --- | --- | --- |
| `trip_id` | uuid | composite key to `trips` |
| `name` | text | 1–60 characters; unique per trip by `name_key` among undeleted rows (AC-1.8) |
| `group_key` | text | one of the 12 group keys |
| `quantity` | text, null | up to 20 characters |
| `note` | text, null | up to 100 characters |
| `is_not_must` | boolean | copied from the regular item; default false |
| `regular_item_id` | uuid, null | the regular item it came from |
| `carried_over` | boolean | default false |
| `checked_at`, `checked_by` | timestamptz, uuid, null | set and cleared together (AC-2.2) |

`created_by` is "added by". Index: `(house_id, name_key)` for suggestions (R3). A finished trip's items can't be changed (trigger).

## Live updates (Realtime)

In migration 0016 (T003).

- **Trigger** `shopping.announce_change` on `trips` and `trip_items` (after insert or update): calls `realtime.send(payload, 'changed', 'shopping:' || house_id, true)` with `payload = { list_id, trip_id }`. It's a security definer function owned by the migration's role, so members need no rights on Realtime's tables.
- **Policy** `shopping_members_receive` on `realtime.messages`, for select by `authenticated`: `extension = 'broadcast'` and `shopping.may_receive(realtime.topic())`, which is true when the topic is exactly `shopping:` followed by a house id and `platform.is_member_of` that id (a malformed topic is refused, not an error). No insert policy, so phones can't send. Realtime adds its own message `id` to the payload.
- **One message per changed row:** finishing a trip that carries over items sends a few; phones combine bursts into one refresh. `realtime.send` never fails the change itself (it turns its own errors into warnings).
- **Later policies on `realtime.messages`:** Postgres joins them with OR, so another module's policy must, like this one, check its own topic prefix and refuse everything else.
- **When it's checked:** Realtime applies the policy when a phone joins the channel and when its sign-in is renewed, not on every message (T003, measured locally).
- **Setting:** Realtime's "Allow public access" is off on both projects (setup guide, 2.7). The local Supabase has no such setting in `config.toml`; the app and the tests always join private channels, and the tests show a public channel of the same name hears nothing.

## finance (additions)

- `createShoppingExpenses(tx, input)`: creates the trip's 0–2 expenses (R4); source `shopping`, `source_id` the trip.
- `listExpensesBySource(tx, source, sourceIds)`: current amount and deleted state of each (R5).
- `findDefaultCategory(tx, key)`: the house's category with that default key, if any (R6).

Function details are in [contracts/shopping-module.md](contracts/shopping-module.md). No finance table changes: `source = 'shopping'` is already allowed (spec 003, data-model.md).

## identity and platform

- `identity.setup_steps.step` allows `shopping` (check constraint and `setupStepSchema`), after `money`.
- `platform.release_switches`: a `shopping` row, off.

## Migration 0014_shopping.sql

The schema and its grants, the four tables and their rules, the new setup step and switch, and, for every existing house, its Supermarket list (with the house's `supermarket` category, if any) and its first trip (AC-3.7).

- **`shopping.add_main_list(house, category)`** adds a house's Supermarket list and its first trip, once. The category is passed in by the caller (money's `supermarket` category, or null), so shopping's SQL never reads finance's tables. The migration, the seed (whose test houses are created after the migrations run) and `setUpHouseShopping` (T004) all use it.
- **Migration 0015_shopping_rules.sql** (T002, after review) tightens 0014: an item can't be added or changed while its trip is being finished (a share lock on the trip); nobody is still going on a finished trip; a list's kind and `is_main` never change; regular items only on recurring lists; quantity and note limits count every character.
- **The live-update trigger and policy** are in migration 0016 (T003), not 0014: 0014 is applied to the test database before the live-update proof is merged, and an applied migration is never edited.

## Suggested items for the setup step (R9)

About 40 items, translated, grouped. Proposed list, for the owner to check:

| Group | Items |
| --- | --- |
| Fruit and vegetables | Cucumbers, Tomatoes, Onions, Potatoes, Carrots, Lemons, Bananas, Apples |
| Dairy and eggs | Milk, Cottage cheese, Yellow cheese, White cheese, Yogurt, Butter, Eggs |
| Bread and bakery | Bread, Pita, Challah |
| Meat and fish | Chicken breast, Minced meat, Schnitzel |
| Pantry | Rice, Pasta, Hummus, Tahini, Olive oil, Sugar, Flour, Coffee, Tea, Salt, Canned tuna |
| Frozen | Frozen vegetables |
| Drinks | Mineral water, Soda water |
| Snacks and sweets | Bamba (not-must), Biscuits (not-must) |
| Cleaning and household | Toilet paper, Dish soap, Laundry detergent, Paper towels, Garbage bags |
| Personal care and pharmacy | Shampoo, Toothpaste |
| Baby | Nappies, Wet wipes |
