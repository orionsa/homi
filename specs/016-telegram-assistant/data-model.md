# Data model: An assistant in Telegram

One new schema, `assistant`, in migration 0051. Every table is an ordinary household table (`platform.enable_household_table`): house isolation, audit, soft delete, keys on `(house_id, id)`. The standard columns aren't repeated.

## assistant.house_settings

| Column | Type | Rule |
| --- | --- | --- |
| house_id | uuid | One row per house |
| is_on | boolean | Off by default; no row means off. Only an admin may change it, checked by the database too |

Who and when: `updated_by`, `updated_at`, and the audit log.

## assistant.telegram_links

| Column | Type | Rule |
| --- | --- | --- |
| member_id | uuid | An active adult. One live link per member |
| telegram_user_id | bigint | Telegram's number for the account. One live link per account, across all houses |
| telegram_name | text | `@username`, or the first name if there is none; 1–100 characters |
| linked_at | timestamptz | |
| ended_at, ended_reason | | `disconnected`, `replaced`, `left`, `removed`, `house_deleted`; both or neither |

A member reads only their own. Nobody signed in writes it directly; the functions below do.

## assistant.connect_links

| Column | Type | Rule |
| --- | --- | --- |
| member_id | uuid | |
| code_hash | text | SHA-256 of the code. The code itself is never stored |
| expires_at | timestamptz | 10 minutes after it's made. Making a new one, or turning the assistant off, ends the older one |
| used_at | timestamptz | |

## assistant.messages

One handled message. **Never its text.**

| Column | Type | Rule |
| --- | --- | --- |
| member_id | uuid | Who wrote it. A member reads only their own |
| chat_id, message_id | bigint | Together unique, so a message is handled once |
| state | text | `working`, `saved`, `answered` (research R6) |
| outcome | text | `added`, `asked`, `nothing`, `failed`, `limit`; null while working |
| notes | text[] | What else the answer says, as fixed codes (`src/modules/assistant/schemas.ts`). Only lower-case letters, so no words of a message fit |
| used_ai | boolean | Counts towards the daily limits |
| attempts | smallint | 1 or 2 |
| claimed_at | timestamptz | When reading it began |
| answer_message_id | bigint | The bot's answer, to change it after Undo |
| undone_at | timestamptz | |

## assistant.message_results

What a message added, for the answer and Undo.

| Column | Type | Rule |
| --- | --- | --- |
| message_id | uuid | |
| kind | text | `task`, `expense`, `item_added`, `item_quantity`, `item_unchanged` |
| record_id | uuid | A plain id: keys don't cross modules |
| saved_at | timestamptz | The record's last-changed time when it was saved |
| previous_quantity | text | Only for `item_quantity` |
| position | smallint | The order in the answer |

## assistant.open_questions

| Column | Type | Rule |
| --- | --- | --- |
| member_id | uuid | One open question per member |
| message_id | uuid | The message it came from |
| question_message_id | bigint | Telegram's number of the question, to take its buttons away once it's closed |
| asks_for | text | `amount`, `confirm_amount`, `category`, `person`, `time`, `list` |
| waiting | jsonb | The thing being asked about, its options, and any others still to ask about, one at a time (AC-3.3). A list; checked with Zod. **Null once answered, dropped or expired** |
| expires_at | timestamptz | 55 minutes after asking |
| closed_at | timestamptz | |

`waiting` is the only place a message's words are kept. The table's audit entries leave it out, and the nightly backup leaves out the table's data.

## Functions

| Function | For | Does |
| --- | --- | --- |
| `assistant.sender_of(telegram_user_id)` | signed-out role | `linked` with the login and language; `off` when the house turned it off; otherwise `unknown` |
| `assistant.use_connect_link(code_hash, telegram_user_id, name)` | signed-out role | Links, or says `expired` or `taken` |
| `assistant.disconnect()` | the member | Ends their own link |
| `assistant.release_member(member)`, `release_house()` | the member or an admin | Ends links and empties questions, in the same transaction as leaving, removal or house deletion |
| `assistant.erase_member(member)` | erasure path only | Deletes the person's rows here for good, with their audit entries |
| `assistant.forget_expired()` | the database's own schedule, every 5 minutes | Empties expired questions. Never calls the app |

## Changes elsewhere

- `platform.release_switches`: a new row, `assistant`, off.
- No other module's tables change. Tasks, finance and shopping each gain one read function for "unchanged since" (research R11).
- New code and migrations go live seconds apart; nothing uses the schema until the switch is on.

## Size

About 40 messages a day is under 5 MB a year. Old rows aren't removed; they hold no text.
