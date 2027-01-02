# The assistant in Telegram

An adult writes to Homi in Telegram the way they'd write to a person, and Homi adds the tasks, appointments, shopping items and expenses in the message. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain); what each thing means is in its own document ([tasks](tasks.md), [shopping](shopping.md), [finance](finance.md)).

## Change log

- 2027-01-02: Created with spec 016 (product owner).

## What it does

> **Noa:** dentist for Noam Tuesday at 4, we're out of milk, and I paid 240 at the supermarket
>
> **Homi:** Added: the appointment, the milk and the expense, with a button to undo and a link to each.

- **One Homi bot for all houses,** in a private chat. Homi works only in the house of the person writing. It leaves groups.
- **It adds; it doesn't change or delete.** The two exceptions are Undo of its own message, and the quantity of an item already on a list. It doesn't answer questions about what's in Homi.
- **Text only,** in Hebrew or English. The bot answers in the person's Homi language.
- **Everything follows the same rules as adding it in Homi,** and its author is the person who wrote.

## Turning it on

- **Off for every house** until an admin turns it on in House settings → Assistant, after a note that says what is sent to whom. Any admin can turn it off again, at once.
- **Each adult connects their own Telegram** in Profile → Telegram, with a link that works once and for 10 minutes. They see which account is connected and can disconnect it.
- One Telegram account per member, and one member per Telegram account. Connecting another account replaces the first.
- Turned off and on again, adults who are still in the house are connected as before. Leaving, being removed or deleting the house ends the connection.

## How it reads a message

| What's written | What's added |
| --- | --- |
| A job with a day and a time | An appointment |
| A job without a time | A to-do, due that day if one was given |
| A meeting or visit on a day, without a time | It asks for the time; "No time" makes it a to-do |
| Nobody named to do it | The open pool |
| Shopping with no list named | The house's first recurring list |
| An expense | The amount written, the category that fits best, and otherwise must, paid by the writer, today |

- Days and times are in the house's time zone. A weekday is the next one still to come. An hour from 1 to 7 with nothing else said is in the afternoon or evening.
- **It never makes up an amount.** With none, or one that isn't in shekels, it asks. An amount written in words gets a quick "₪200?" first.
- **It asks when it isn't clear** who, which category or which list. One question at a time, and the clear things are added straight away. A question can be answered for 55 minutes.
- **The answer lists what was really saved,** with everything Homi filled in by itself.

## Undo

One tap removes everything that message added, within 24 hours. Something that was changed or used since stays, and the bot says so.

## Limits

- 100 messages a day for a person and 200 for a house, until midnight in the house's time zone.
- At most 10 tasks and expenses, or 100 shopping items, in one message.
- The free AI allowance is shared by all houses. When it runs out, or anything else goes wrong, nothing is added and the bot says so.

## Privacy

What is sent to Telegram and to the AI service, and what Homi keeps, is in [privacy.md](privacy.md#what-the-privacy-page-says). Homi doesn't keep the text of messages. It keeps the words of an open question only until it's answered, for under an hour.

## Not yet

Questions about what's in Homi ("what's on tomorrow?"), voice notes, photos of receipts, events, repeating tasks, bills, income, refunds and tags.
