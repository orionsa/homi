---
description: "Tasks for spec 016 — An assistant in Telegram"
---

# Tasks: An assistant in Telegram

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/assistant.md](contracts/assistant.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV). Every criterion is in the name of at least one automated test, starting `016 AC-x.y`. No manual-only exceptions. Automated tests never call Telegram or an AI: they use the fakes.

**Organization**: on 2027-01-02 the product owner asked for all of it in one go, in one pull request, with the keys added afterwards. So T001 to T009 were built together, one commit for each part that can stand alone. T010, the release, is on its own.

**Release switch** (`assistant`): every page, card, action and message checks it. Off in production until the product owner turns it on.

**Calls per day** (processor-time budget): none when nobody writes; one per message or button press, about 40 to 60 a day for one house.

`(shell)/` stands for `src/app/(app)/(shell)/`.

---

- [x] T001 Read a household message: the AI client, what it gets and returns, the rules and the message set, in src/modules/assistant/
  - **Blocked by**: none
  - **Covers**: AC-2.2 (rules part), AC-2.3, AC-3.1 (rules part), AC-5.6, AC-6.1 (client part), AC-6.2
  - **Files**:
    - src/modules/assistant/reading/, rules/ (`day`, `time`, `amount`, `words`, `plan`, `house-names`), client/ai.ts, check/;
    - tests/assistant/ (`messages`, `labels`, `compare`), vitest.assistant.config.ts, `npm run assistant:check`;
    - tests/fakes/ai-server.ts.
  - **Acceptance criteria**:
    - The AI gets the date and time, and names with short labels, and nothing else. It gets no tools.
    - Code works out days, times and amounts; an amount counts only if its digits are in the message.
    - The set has at least 50 made-up messages, most in Hebrew. CI never calls a real AI.
  - **Tests**:
    - Unit: `rules/messages.test.ts` (the whole set through the rules), `rules/rules.test.ts`, `client/client.test.ts`, `tests/assistant/compare.test.ts`.
  - **How to test manually**: `npm run assistant:check` with a real key: at least 90%, no wrong amount ([runbook, part 3](../../docs/runbooks/assistant.md#3-check-that-it-reads-hebrew-well-enough)).

- [x] T002 Settings, the switch, the webhook and the Telegram client, in src/app/api/telegram/route.ts
  - **Blocked by**: T001
  - **Covers**: AC-5.3, AC-5.4, AC-6.5
  - **Files**:
    - src/lib/env.ts, release-switches.ts, log.ts, src/proxy.ts, .env.example, scripts/setup-local.ts, scripts/check-vercel-env.ts;
    - src/lib/telegram/handler.ts, src/app/api/telegram/route.ts, src/modules/assistant/client/;
    - scripts/telegram-webhook.ts, scripts/fake-telegram.ts, tests/fakes/telegram-server.ts.
  - **Acceptance criteria**:
    - The secret is checked in constant time before the body is read.
    - All seven settings or none; outside local runs no fake address is accepted.
    - Logs never hold the bot's key, a Telegram address, message text or names.
  - **Tests**:
    - Unit: env, log, proxy, setup and webhook-command tests. Integration: `assistant-safety.test.ts`. Browser: `assistant.spec.ts`.
  - **How to test manually**: Runbook, parts 2 and 4: connect the test bot, write "hello", and get "how to connect".

- [x] T003 The `assistant` schema and its functions, in supabase/migrations/0051_assistant.sql
  - **Blocked by**: T002
  - **Covers**: AC-5.7 (database part), AC-5.9
  - **Files**:
    - supabase/migrations/0051_assistant.sql, supabase/tests/assistant.test.sql, conventions.test.sql, job_calls.test.sql, src/lib/db/types.ts;
    - tests/integration/isolation.test.ts, tests/integration/fixtures.ts, .github/workflows/backup.yml.
  - **Acceptance criteria**:
    - Six household tables; a member reads only their own rows; nobody signed in writes links or codes directly.
    - A question's words are left out of the audit log and the backup, and emptied within the hour by a schedule that never calls the app.
  - **Tests**:
    - Database: `assistant.test.sql`. Integration: isolation, erasure.
  - **How to test manually**: Nothing to see.

- [x] T004 Turning it on and connecting Telegram, in (shell)/settings/house/assistant/ and (shell)/profile/telegram/
  - **Blocked by**: T003
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-1.6, AC-1.7, AC-1.8, AC-5.2, AC-5.5
  - **Files**:
    - the two screens and their actions, assistant-server.ts, the cards in House settings and Profile;
    - src/modules/assistant/commands/ (`settings`, `link`, `release`), queries/;
    - src/lib/qr.ts, src/ui/components/QrCode.tsx and its gallery section; package `uqr` 0.1.3;
    - the leave, remove and delete-house actions; messages/he.json, en.json.
  - **Acceptance criteria**:
    - Only an admin can turn it on or off, checked by the database too.
    - The code works once, for 10 minutes, and is stored only as a hash.
  - **Tests**:
    - Integration: `assistant-link.test.ts`. Browser: `assistant.spec.ts`, phone and computer, he and en.
  - **How to test manually**: Quickstart, scenario 1.

- [x] T005 Adding what a message asks for, in src/modules/assistant/commands/handle-update.ts and save.ts
  - **Blocked by**: T004
  - **Covers**: AC-2.1, AC-2.2, AC-2.4, AC-2.5, AC-2.6, AC-2.7, AC-2.8, AC-2.9, AC-2.10
  - **Files**:
    - src/modules/assistant/commands/ (`handle-update`, `records`, `save`), rules/answer.ts, queries/added-things.ts;
    - src/modules/shopping/ (`addItems`, `getItems`).
  - **Acceptance criteria**:
    - What's added and the message's own row are saved in one transaction, so a repeat adds nothing.
    - The answer is written from the saved records, never from the AI's words.
  - **Tests**:
    - Integration: `assistant-adding.test.ts`.
  - **How to test manually**: Quickstart, scenario 2.

- [x] T006 Asking when something is missing, in src/modules/assistant/rules/reply.ts
  - **Blocked by**: T005
  - **Covers**: AC-3.1, AC-3.2, AC-3.3, AC-3.4, AC-3.5, AC-3.6
  - **Files**:
    - src/modules/assistant/rules/reply.ts, commands/records.ts, commands/handle-update.ts.
  - **Acceptance criteria**:
    - One open question per person, for 55 minutes. An answer is read by code first, and by the AI only if it doesn't fit.
  - **Tests**:
    - Integration: `assistant-questions.test.ts`.
  - **How to test manually**: Quickstart, scenario 3.

- [x] T007 Undo, in src/modules/assistant/commands/undo.ts
  - **Blocked by**: T005
  - **Covers**: AC-4.1, AC-4.2, AC-4.3
  - **Files**:
    - src/modules/assistant/commands/undo.ts;
    - `isTaskUntouched` (tasks), `isExpenseUntouched` (finance), `isItemUntouched` and `restoreQuantity` (shopping).
  - **Acceptance criteria**:
    - Ordinary soft deletes, as the person. What was changed or used since stays.
  - **Tests**:
    - Integration: `assistant-questions.test.ts`.
  - **How to test manually**: Quickstart, scenario 4.

- [x] T008 Limits and failures, in src/modules/assistant/commands/handle-update.ts
  - **Blocked by**: T005
  - **Covers**: AC-5.8, AC-6.1, AC-6.3, AC-6.4
  - **Files**:
    - src/modules/assistant/commands/, `assistant.count_reading` in the migration.
  - **Acceptance criteria**:
    - Counted under a lock for the house, for the day in its time zone.
    - Whatever goes wrong, nothing is added and the person is told.
  - **Tests**:
    - Integration: `assistant-safety.test.ts`.
  - **How to test manually**: Quickstart, scenario 6.

- [x] T009 Trick messages, the privacy page, the release gate and the documents, in src/app/(public)/privacy/page.tsx
  - **Blocked by**: T008
  - **Covers**: AC-5.1, AC-5.7
  - **Files**:
    - src/app/(public)/privacy/page.tsx, messages/he.json, en.json;
    - tests/e2e/production/assistant.spec.ts, (shell)/profile/release-gate.test.ts, tests/e2e/look/addresses.ts;
    - docs/product/assistant.md and the product, architecture and runbook documents; the constitution (3.2.0).
  - **Acceptance criteria**:
    - Whatever a message says, it can only add to the writer's own house.
    - The privacy page names the AI service from the settings.
    - In production nothing shows while the switch is off.
  - **Tests**:
    - Integration: `assistant-safety.test.ts`. Browser: `assistant.spec.ts`, production copy.
  - **How to test manually**: Quickstart, scenario 5; and read `/privacy` in Hebrew and English on the preview: **its wording needs the owner's approval**.

---

## Release

- [ ] T010 Release the assistant, with docs/runbooks/assistant.md
  - **Blocked by**: T001 to T009 merged
  - **Covers**: nothing new
  - **Files**: docs/product/assistant.md (change-log line), this file.
  - **Steps, by the product owner**:
    1. Runbook, parts 1 to 4: the test keys, `npm run assistant:check`, and the whole quickstart on the test address. This is where two things are found out that couldn't be while building: how well the free model reads Hebrew (SC-001), and that Telegram gets through Vercel's protection (research R13).
    2. Vercel → Usage before and after 40 messages: under 48 seconds together (SC-006).
    3. Approve the privacy page's wording.
    4. Runbook, part 5: the production keys, the switch, and each adult connects.
    5. The phone checks in [pre-production checks](../../docs/pre-production-checks.md#telegram).
    6. Two weeks later: does the household add at least half of its things this way (SC-007)?
