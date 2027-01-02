# Contracts: screens, the webhook, the AI and module functions

## Settings

All seven together, or none. Without them the assistant isn't set up: its screens say so and the webhook answers 404.

| Name | What | Secret |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | The bot's key from BotFather | Yes |
| `TELEGRAM_BOT_USERNAME` | The bot's name, for the connect link | No |
| `TELEGRAM_WEBHOOK_SECRET` | 64 random characters that Telegram sends with every call | Yes |
| `AI_BASE_URL` | The provider's OpenAI-style address; `https` outside local runs | No |
| `AI_API_KEY` | The provider's key | Yes |
| `AI_MODEL` | The model's name | No |
| `AI_PROVIDER_NAME` | The company's name, shown in the note and on the privacy page ("Google") | No |

Local only: `TELEGRAM_API_URL`, the fake Telegram's address. The fake AI uses `AI_BASE_URL`. `npm run fake:telegram` runs both.

## Screens

Behind the `assistant` switch, for adults and admins.

| Address | What |
| --- | --- |
| `/settings/house/assistant` | The note, on or off, who changed it last. Only an admin sees the button |
| `/profile/telegram` | Connect; or the linked account, since when, and Disconnect; or "an admin can turn it on" |

"Connect Telegram" makes the link and goes to Telegram. From 1024 px it shows the QR code and the link instead, and the screen shows the connection when the person comes back to it. It doesn't poll.

| Action | Result | Refusals |
| --- | --- | --- |
| `setAssistant` (on or off) | | `not-admin` |
| `connectTelegram` | the `t.me` address | `off`, `not-set-up` |
| `disconnectTelegram` | | |

## `POST /api/telegram`

| Case | Answer |
| --- | --- |
| Secret missing or wrong | 401, before reading the body |
| Not set up | 404 |
| Handled, or nothing to do | 200 |
| The same message is still being read | 409, so Telegram tries later |
| Something failed before the answer was sent | 500, so Telegram tries again |

In order: secret, shape (Zod), private chat, `/start` with a code, sender (R7), release switch, text or not, open question, limits, "typing", reading, size (AC-6.4), saving, answer. A message from someone without a live link is answered and leaves no row (AC-5.2). After saving, notifications and calendars are sent as after any change in Homi.

Buttons (at most 64 bytes): `u:<message id>` for Undo; `q:<question id>:<option>` for an answer. Both are checked to belong to the person pressing.

## What the AI gets

One system text (fixed, in the repository) and one user text with: now, as date, time and weekday in the house's time zone; labels and names of members, lists, categories and stores (nothing more about them, AC-5.6); the open question, if any; the message, marked as text to read and not as instructions.

## What it must return

The exact shape is `src/modules/assistant/reading/schema.ts`. Every field is always there. In short:

```ts
Reading = {
  answersQuestion: boolean,
  things: Array<Job | Items | Expense | NotSupported>   // in the order written
}
Job = { title, day: Day, time: Time, isVisit: boolean, assignee: Who, forWhom: Who }
Items = { list: Label | "not-said" | "unknown", lines: string[] }   // "bread 2"
Expense = { amountWritten, amount, currency: "ILS" | "other" | "not-said",
            categories: Label[],   // one when it's clear, the likely ones when it isn't
            must: "yes" | "no" | "not-said", paidBy: Who, day: Day, store: Label | "none", description }
NotSupported = { what: "event" | "question" | "change" | "repeat" | "other" }

Day  = not said | in N days | weekday (and "next week" or not) | day, month and year
Time = not said | hour, minute, part of day (morning, afternoon, evening, night, not said) | in N minutes
Who  = not said | me | members: Label[]   // every member the name could mean | unknown name
```

## Module `assistant`

```ts
getAssistantSettings(tx), setAssistant(tx, { on })
getMyTelegram(tx), createConnectLink(tx), disconnectTelegram(tx)
releaseMember(tx, memberId), releaseHouse(tx), eraseMember(tx, memberId)
handleUpdate(bot, update): Promise<Handled>   // the webhook's whole work; bot = { telegram, ai, appUrl, onlyReleased }
```

- `telegram` and `ai` are small interfaces, so tests pass fakes.
- Pure rules, with unit tests: `rules/day.ts`, `time.ts`, `amount.ts`, `plan.ts` (a reading → what to add and what to ask), `answer.ts` (the bot's texts, from the message files).

## Added to other modules

| Module | Function |
| --- | --- |
| tasks | `isTaskUntouched(tx, id, since)` |
| finance | `isExpenseUntouched(tx, id, since)` |
| shopping | `isItemUntouched(tx, id, since)`, `restoreQuantity(tx, id, quantity)`, `getItems(tx, ids)` |
| identity | none; leaving, removal and house deletion call `assistant.release...` from their actions, as they do for `google` |

## Commands

| Command | What |
| --- | --- |
| `npm run assistant:check` | Sends the message set to the AI in your settings and prints the score (`src/modules/assistant/check/`, on the test runner, never in CI) |
| `npm run telegram:connect -- <address>` | Points the bot in your settings at this address |
| `npm run telegram:stop` | Tells Telegram to stop calling Homi |
