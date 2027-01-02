# Research: An assistant in Telegram

Decisions for [plan.md](plan.md), each with its reason and what else was considered. Outside facts were searched on 2027-01-02, limited to the official sites (sources at the end). The pages themselves couldn't be opened from the planning session, so anything marked **to confirm** is checked in the step that first needs it.

## R1. One AI call per message, and Homi does the rest

- **Decision:** Homi sends the message to the AI once and gets back a structured **reading**: a list of things the person asked for. The AI gets no tools and no access. Ordinary code turns the reading into Homi's own inputs, checks them and saves them with the commands the forms use (`createTask`, `addItems`, `createExpense`).
- **The AI says what was written; Homi works out what it means.** It answers "Tuesday", "4, part of day not said", "amount written as 240". Code then finds the date, applies "1 to 7 is afternoon", and checks the amount (AC-2.3, AC-3.1). Calendar arithmetic is where language models slip, and plain code can be tested.
- **People, lists, categories and stores are sent as short labels** (`m1`, `c3`), never database ids. A label Homi didn't send is refused (AC-6.2). So even an AI that was tricked can only name things in the writer's own house (AC-5.1).
- **Why:** one call is the cheapest on the free allowance, the quickest, and the easiest to test.
- **Alternatives:** an agent that calls tools in a loop (several calls per message, harder to limit); MCP (for outside AI apps to use Homi; Homi calls its own functions directly); rules without AI (can't read free Hebrew).

## R2. Any provider, through the OpenAI-style interface

- **Decision:** a small client of our own, with `fetch`: `POST {AI_BASE_URL}/chat/completions`, a bearer key, `AI_MODEL`, and `response_format` with a JSON schema made from the Zod schema. No SDK.
  - Only widely supported fields are sent: no `reasoning_effort`, no provider-specific options. Forum reports show those differ between Gemini models.
  - The schema avoids optional and nullable fields: every field is present, and "not said" is a value. Reports of trouble with optional fields through Google's compatible address are the reason.
  - Whatever comes back is checked with Zod. An answer that doesn't fit gets one more try if there's time, then counts as a failure (AC-6.1).
  - 30 seconds in total, retry included. A "too many requests" answer isn't retried.
- **Default:** Google's compatible address, `https://generativelanguage.googleapis.com/v1beta/openai`.
- **Why no SDK:** one request with one shape; a package would only add updates to follow.

## R3. The free allowance decides the model

- **Found:** limits are per Google Cloud project and the day's count resets at midnight Pacific time (10:00 in Israel, for most of the year). Google shows the numbers only in AI Studio. Developers in Google's forum report about **500 requests a day for Flash-Lite** and **only 20 a day for the newest Flash**.
- **Decision:** aim for the current Flash-Lite model. The message set (R4) decides if its Hebrew is good enough.
- **What it means:** about 500 messages a day for **all houses together**. That's plenty for one house, and about two and a half houses at their full daily limit of 200.
- **To confirm** by the owner in AI Studio, in step 1: the model's exact name and its free limits.
- **If Flash-Lite isn't good enough:** stop and ask. The choices are another free provider, or paid use.

## R4. Measuring that it understands

- **Decision:** `tests/assistant/messages.ts`: at least 50 made-up messages with the right reading for each, most in Hebrew, some mixed, some with missing parts, some written to trick the assistant. `npm run assistant:check` sends them to the AI in the settings and prints what was right, wrong and how long it took (SC-001).
- It runs by hand, before a release and before changing the model. **Not in CI:** it needs a key and uses a tenth of the day's allowance, and CI must not fail because an AI had a bad day.
- CI tests everything else with a fake AI that returns prepared readings, wrong ones included.
- **It's the first step built,** because if no free model reads Hebrew household messages well, nothing else is worth building.

## R5. How a message arrives

- **Decision:** a webhook, `POST /api/telegram`. Telegram calls it once per message; Homi never asks.
  - The first check is the secret header `X-Telegram-Bot-Api-Secret-Token`, compared in constant time as job secrets are. Wrong or missing: 401, and nothing else runs (AC-5.3).
  - The address is left out of the request proxy, like `/api/jobs/`: nobody is signed in there, and it saves processor time.
  - Registered with `allowed_updates` limited to messages, button presses and being added to a chat, and at most 4 calls at the same time.
- **The work is done before answering Telegram.** Telegram repeats a call that fails and gives up after a while, so a crash in the middle isn't a lost message. Answering first and working afterwards would lose it.
- **Alternatives:** asking Telegram every few seconds (breaks the processor-time budget); a queue of our own (Telegram already is one).

## R6. Exactly once, and an answer always

Each message has a row with a state, unique by chat and message number.

| State | Means | If Telegram sends it again |
| --- | --- | --- |
| `working` | Being read; nothing saved yet | Under 60 seconds: "not now", so Telegram tries later. Older: it crashed, so it's read again, once |
| `saved` | Saved; the answer may not have reached Telegram | The answer is sent again |
| `answered` | Done | Nothing |

- What's added and the move to `saved` are **one transaction**, so a repeat can't add twice (AC-2.9) and a message is saved whole or not at all (AC-2.7).
- **The answer is written from the saved records,** read back from the database, never from the AI's words. So it can't list something that isn't there.

## R7. Who is writing

- **Decision:** a database function, `assistant.sender_of(telegram_user_id)`, answers with the login behind a live link: an active adult, in a house that isn't deleted, where the assistant is on. Everything after that runs in `withUserTransaction` as that person, with the same Row Level Security as on screen (AC-5.1).
- The function is `security definer` and callable by the signed-out role, like the sign-in limit's (decision #44). The schema isn't exposed through Supabase's public API, so only Homi's server can call it, after the secret check.
- It's asked again **for every message and button press**, so leaving, removal, house deletion and switching off work at once (AC-5.5).
- The full-access role isn't used.
- **Alternatives:** the service role (skips house isolation, and is for scheduled jobs only); a stored session for each person (a long-lived secret to protect).

## R8. Linking

- **Decision:** "Connect Telegram" makes 32 random bytes, stores only their SHA-256 hash with a 10-minute end, and opens `https://t.me/<bot>?start=<code>`. Telegram allows up to 64 characters from `A-Z a-z 0-9 _ -`; the code is 43.
- On "Start", `assistant.use_connect_link` ends any older link of that member, refuses a Telegram account linked elsewhere, and marks the code used, in one step (AC-1.5, AC-1.7, AC-1.8).
- **QR code on computers:** the `uqr` package (0.1.3, MIT, no dependencies, published well over 14 days ago), drawn as SVG on Homi's server. Nothing goes to an outside QR service, which would see the code.
- **Alternatives:** typing a code into the bot (slower, and the spec rules it out); Telegram's login widget (runs Telegram's script inside Homi).

## R9. An open question holds text, for under an hour

- **Decision:** the reading that waits for an answer is kept in one row per member. It's the only place words from a message are stored.
  - It can be answered for 55 minutes. A small schedule **inside the database** empties expired ones every 5 minutes, so nothing is older than an hour (AC-5.7). It never calls the app. It's emptied at once when answered or dropped.
  - Its contents are left out of the audit log (as the Google tokens' are, migration 0045) and of the nightly backup.
- **Answers:** buttons carry the question's id and the option's number. Typed text is first read by code as the missing part ("350", "16:30", a member's name). Only if it doesn't fit does it go to the AI, together with the question (AC-3.4).
- **The test for schedules** (`supabase/tests/job_calls.test.sql`) requires every schedule to go through the function that calls the app. It gets one named exception for this one, and a check that its command doesn't call the app.

## R10. Amounts

- **Decision:** an amount is accepted only if its digits are in the message ("240", "1,200", "85.50"). An amount the AI read from words ("מאתיים", "two hundred", "אלף") isn't saved at once: the bot asks with a button, "₪200?".
- **Why:** it makes "never an amount the person didn't write" a rule in code, not a hope about the AI (AC-3.1).

## R11. Undo

- **Decision:** for each thing added, Homi keeps its kind, its id, the moment it was saved and, for a shopping item whose quantity changed, the earlier quantity. Undo removes it with the ordinary delete commands.
- **"Changed since"** (AC-4.2): the record's last-changed time isn't the saved moment any more, or it has a refund, a comment or a photo. Each module answers that for its own records, compared inside the database, whose times are finer than JavaScript's.
- An item whose trip was finished stays, and the bot says so.

## R12. Limits

- Messages sent to the AI are counted from the message rows, by member and by house, for the day in the house's time zone. The count and the new row happen under a lock for the house, so two messages at once can't both be the last one (AC-5.8).
- Button presses, and answers read by code alone, don't count.
- At most 4 calls at once (R5) makes a flood wait at Telegram.

## R13. Testing against real Telegram before merging

- A bot has one webhook address, so there's one test bot, normally pointing at the **fixed test address**. `npm run telegram:connect -- <address>` points it at a preview while testing a pull request, and back again afterwards. `npm run telegram:stop` stops it (AC-6.5).
- Previews and the test address are behind Vercel's sign-in. The address given to Telegram carries Vercel's bypass value in its query. **To confirm** in step 2; if it doesn't work, the test bot needs another way in and I stop and ask.
- Locally and in CI: a fake Telegram and a fake AI, as spec 011 has a fake Google.

## R14. Rules of the services

- **Telegram:** the Bot API is official and free at this volume. Bots must have a privacy policy; Homi's page covers it. Breaking the rules can also affect the account that made the bot (told to the owner on 2027-01-02).
- **Google, free tier:** Israel is on the list of available countries. The terms:
  - say people may read free-tier messages and that personal information shouldn't be sent. The owner accepted this for their own house; the note in AC-1.1 tells every other house;
  - require users to be **18 or older**. Homi's terms already do, and kids have no login. If kids get a login later, they can't use this assistant with Google;
  - allow only **paid** use in an app offered to people in the **EU, Switzerland or the UK**. So a friend living there can't use it on the free tier.

## R15. Secrets and logs

- New settings are in [contracts/assistant.md](contracts/assistant.md#settings). The bot's key is part of every Telegram address, so Homi never logs those addresses; a test checks that no log line holds the key, message text or names.
- Keys: in Vercel, different for Production and Preview. In AI Studio, two Google Cloud projects with billing off.

## R16. An extra wall for calls without the secret

- Vercel's free plan allows 3 firewall rules per project, and a rule can look at the path and a header. Blocking calls without the secret header there would save even the cheap first check. It isn't confirmed that a rule can say "header missing" on this plan, so it's an **optional** step in the runbook, not something the feature relies on.

## Sources

- [Telegram Bot API](https://core.telegram.org/bots/api), [bot features](https://core.telegram.org/bots/features), [bots FAQ](https://core.telegram.org/bots/faq), [developer terms](https://telegram.org/tos/bot-developers)
- Gemini: [OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [terms](https://ai.google.dev/gemini-api/terms), [regions](https://ai.google.dev/gemini-api/docs/available-regions); free limits reported by developers: [Flash-Lite](https://discuss.ai.google.dev/t/gemini-3-1-flash-lite-free-tier-stable-api-and-quota-enforcement-clarification/211324), [Flash](https://discuss.ai.google.dev/t/gemini-3-8-flash-free-tier-20-rpd-is-too-limited-for-practical-evaluation/180609)
- Vercel: [function usage](https://vercel.com/docs/functions/usage-and-pricing), [firewall rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)
