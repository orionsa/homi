# Implementation Plan: An assistant in Telegram

**Branch**: `claude/hopeful-carson-z5af17` (planning); then each task or batch into `main` | **Date**: 2027-01-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/016-telegram-assistant/spec.md`, approved by the product owner on 2027-01-02. Plan approved by the product owner on 2027-01-02, with its flagged points.

## Summary

An adult writes to a Homi bot in Telegram, and Homi adds the tasks, appointments, shopping items and expenses in the message, asks about what's missing, and offers Undo.

**How:**

- **Telegram calls Homi** once per message, with a secret (R5). Homi never polls.
- **One AI call reads the message; Homi does the rest** (R1). The AI answers what was written. Homi's own code works out dates and amounts, checks everything and saves it with the same commands as its forms.
- **The person comes from the linked Telegram account** (R7), and everything runs as that person, under the house isolation that already exists.
- **Any OpenAI-style provider**, by settings (R2). Gemini's free tier to begin with.
- **Each message is handled once and always answered** (R6), and the answer is written from what was saved.
- **A new `assistant` module** with its own schema, behind a new `assistant` release switch.

Reasons and alternatives: [research.md](research.md). Tables: [data-model.md](data-model.md). Screens, webhook, AI format: [contracts/assistant.md](contracts/assistant.md). Manual tour: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: one new package, `uqr` 0.1.3 (MIT, no dependencies), for the QR code. No Telegram or AI package.

**Storage**: new schema `assistant`, 6 tables; 1 release switch. No files.

**External services**: two new: Telegram's Bot API (free) and an AI provider (Gemini's free tier).

**Testing**: Vitest (rules; integration with a fake Telegram and a fake AI), pgTAP (tables and functions), Playwright (screens; phone and desktop, he and en), a production-mode release gate, and a message set run by hand against the real AI. Test names start with `016 AC-x.y`.

**Target Platform**: Telegram on phones and computers; Homi's two new screens from 320 px wide.

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**: answer within 10 seconds, 9 times out of 10; "typing" shown within 2 (SC-002).

**Constraints**: free tiers; no personal data in the repository or logs; `main` releasable after every merge.

**Calls per day** (processor-time budget): **none when nobody writes**, on production and test together. One call per message and per button press: about 40 to 60 a day for one house. Estimated at half a second of processor time each, that's about 4–6% of the free time; measured before release (SC-006). One new schedule runs inside the database only and never calls the app (R9).

**Scale/Scope**: 1 to 3 houses. 2 screens, 1 webhook, 3 commands.

## Constitution Check

*GATE: passed before research, and checked again after the design, with one amendment to approve.* (Constitution 3.1.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents | The building tasks add `docs/product/assistant.md` and update the overview, houses-and-members, privacy and ui-ux documents. Refinements are flagged below | Pass |
| II. Module boundaries | A new module, `assistant`. It uses `tasks`, `finance`, `shopping` and `identity` only through their `index.ts`. **The constitution lists the modules, so this adds one** (3.2.0) | Needs approval with this plan |
| III. Data safety | Household tables with RLS, audit and soft delete; what a message adds is one transaction; agorot; the house's time zone; erasure covered | Pass |
| IV. Tests | All 41 criteria get a test and a quickstart step, or a stated reason where only a test is practical (limits, repeats). How well the real AI reads can't be a CI test; the closest check is the message set (R4) | Pass |
| V. Simplicity, zero cost | Both services are free. One tiny package. No queue, agent or MCP | Pass |
| VI. Mobile-first, Hebrew-first | `@/ui` only. The bot's texts are in the message files, he and en | Pass |
| VII. Reviewable | Nine build steps, each a small pull request or part of a batch | Pass |
| VIII. Public, production-ready | The switch hides it. Keys only in Vercel. No names, text or keys in logs. The message set is made up | Pass |

## Flagged for the owner

1. **The free allowance is shared by all houses, and probably about 500 messages a day** (R3). Developers report that number for Google's small model; its larger free one gets only about 20. Fine for your house and one or two more. You'll see the real number in step 1.
2. **Hebrew quality is checked first** (R4). Step 1 tests the free model on 50 made-up messages. If it gets fewer than 90% right, I stop and ask before building more.
3. **A friend in the EU, Switzerland or the UK can't use it on Google's free tier** (R14). Google's terms require paid use there.
4. **If kids get their own login later, they can't use this assistant with Google**: its terms require users to be 18.
5. **Amounts written in words get a quick check** (R10): "paid two hundred" → a button "₪200?". Amounts in digits are saved straight away.
6. **A question can be answered for 55 minutes, not 60** (R9), so that nothing you wrote is kept for more than an hour. If you approve, AC-3.5 in the spec changes to say so.
7. **If the admin turns the assistant off, the bot says so** to linked adults. Strangers get only "connect from Homi".
8. **The test bot talks to one address at a time** (R13). Each pull request's "How to test" starts with one command that points it at that preview.
9. **The constitution gets a new module in its list** (version 3.2.0). Approving this plan approves that.
10. **Not confirmed yet, because the official pages couldn't be opened while planning:** that Telegram can reach the test address through Vercel's protection (checked in step 2), and the exact model name and limits (step 1).

## Project Structure

### Documentation (this feature)

```text
specs/016-telegram-assistant/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/assistant.md
├── checklists/requirements.md
└── tasks.md                     # /speckit-tasks
```

### Source Code (repository root)

```text
supabase/migrations/00NN_assistant*.sql, supabase/tests/assistant.test.sql

src/
├── modules/assistant/                       # new
│   ├── index.ts, schemas.ts, errors.ts, current.ts
│   ├── client/   ai.ts, telegram.ts         # fetch, and the interfaces tests replace
│   ├── reading/  prompt.ts, schema.ts       # what the AI gets and must return
│   ├── rules/    day, time, amount, plan, answer
│   ├── commands/ handle-update, save, answer-question, undo, settings, link, release, erase
│   └── queries/  settings, my-telegram
├── modules/tasks, finance, shopping         # "untouched" reads; restoreQuantity
├── app/api/telegram/route.ts                # and its exception in src/proxy.ts
├── app/(app)/(shell)/settings/house/assistant/, profile/telegram/
└── lib/env.ts, lib/release-switches.ts      # 7 settings; FEATURES += "assistant"

messages/he.json, en.json                    # assistant.*, and the privacy page
scripts/telegram-webhook.ts, fake-telegram.ts; src/modules/assistant/check/
tests/assistant/messages.ts; tests/fakes/telegram-server.ts, ai-server.ts
tests/integration/assistant-*.test.ts; tests/e2e/assistant.spec.ts, production/assistant.spec.ts
docs/                                        # product, architecture, decisions, constitution, runbook
```

**Structure Decision**: a new module, because the links, messages and questions belong to none of the existing ones, and it's the only code that talks to Telegram and the AI.

## Build order (input for `/speckit-tasks`)

**Changed by the product owner on 2027-01-02:** everything is built in one go, and the keys come afterwards. So the check of the free model's Hebrew (step 1) and of Telegram reaching the test address (step 2) happen once the code is ready, with the [runbook](../../docs/runbooks/assistant.md). If the model isn't good enough, the settings change, not the code. The assistant stays off until then.

1. **Reading messages:** the AI client, what it gets and returns, the day, time and amount rules, the message set and `npm run assistant:check`. No screens, no database. **You create the AI test key and run the check. Stop here if Hebrew isn't good enough.**
2. **The bot answers:** settings, the `assistant` switch, the webhook with its secret, the Telegram client, the two webhook commands, the fake Telegram. The bot says "connect from Homi" to everyone. **You create the test bot and check it on a preview.**
3. **Database:** the schema and its functions, pgTAP, isolation tests, the schedule inside the database, the backup's exception.
4. **Turning on and linking:** the two screens, `/start`, the QR code, disconnecting, leaving, removal, house deletion, erasure.
5. **Adding:** from a reading to saved records, handled once, the answer with links, notifications and calendars afterwards.
6. **Questions.**
7. **Undo.**
8. **Limits and failures.**
9. **Privacy page (your approval of the wording), access sweep with trick messages, release gate, documents, runbook;** then the release task on its own.

Steps 1, 2 and 3 don't depend on each other, but 1 comes first because it can end the project.

**Decisions to record while building** (`decisions.md`): Telegram's Bot API; an AI provider through the OpenAI-style interface, Gemini's free tier first; the AI reads and code decides; a sender found by a database function instead of the service role; `uqr`; a schedule inside the database that never calls the app.

## Owner actions

| When | What | Secret? |
| --- | --- | --- |
| Now | Approve this plan with its flagged points | |
| Step 1 | In Google Cloud, make the project "Homi AI test" with billing off; in AI Studio, make its key and note the model's free limits. Put the key in `.env.local` and in Vercel's Preview settings | Key |
| Step 2 | In Telegram's BotFather, make the test bot, turn off joining groups, and put its key and a random secret in the same two places | Key |
| Each pull request | Run "How to test", then merge | |
| Step 9 | Approve the privacy page's wording | |
| Release | Make "Homi AI" and the production bot, set Vercel's Production settings, connect the bot, run the quickstart, turn on `assistant` | Keys |

Every pull request that needs one of these has the exact steps. Never paste a key into a chat, a pull request or the repository.

## Risks

| Risk | Mitigation |
| --- | --- |
| The free model doesn't read Hebrew well | Measured first (step 1), before anything depends on it |
| Google changes or ends the free tier | Another provider is a change of settings; the message set shows whether it's good enough |
| A message reaches the wrong house | The house comes only from the link; the database's isolation; labels instead of ids; tests with two houses and trick messages |
| The bot saves something wrong | It says everything it filled in; amounts are checked by code; Undo |
| Vercel pauses the app again | No calls when idle, 4 at once at most, limits, a measurement before release, one command to stop |
| A bot's key leaks | Only in Vercel and `.env.local`; never logged; BotFather replaces it at once (runbook) |
| Google or Telegram suspends the owner's account | Told to the owner, who chose the main account. Separate Cloud projects; low volume; only invited people |
| Nobody uses it | SC-007, two weeks after release, before building questions or voice |

## Complexity Tracking

| Deviation | Why it's needed | Simpler way rejected because |
| --- | --- | --- |
| A schedule that doesn't go through `platform.call_job_when_due` | It empties expired questions inside the database, without calling the app | Calling the app for it costs processor time, and waiting for the next message would keep text for longer than an hour |
