# The assistant in Telegram: keys, connecting, stopping

How to give Homi its Telegram bot and its AI, how to release it, and how to stop it at once (spec 016, [assistant.md](../product/assistant.md)). Until the keys are in place everything else in Homi works, and the assistant's screens say it isn't set up. About 30 minutes for testing and 15 for production. Free, no credit card.

**Never commit any of these values**, and never paste them in a pull request or a chat, with Claude either. They go only in your password manager, in `.env.local` on your computer, and in Vercel.

To stop it now: [Stop it at once](#stop-it-at-once).

## Change log

- 2027-01-02: First version (spec 016).

## What you'll have

Seven settings, all together or none. Testing and production have **different** bots, AI keys and webhook secrets.

| Setting | What | Secret |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | The bot's key, from BotFather | **Yes** |
| `TELEGRAM_BOT_USERNAME` | The bot's username, without `@` | No |
| `TELEGRAM_WEBHOOK_SECRET` | A long random text you make. Telegram sends it with every call, which proves the call is Telegram's | **Yes** |
| `AI_BASE_URL` | The AI service's address. For Google: `https://generativelanguage.googleapis.com/v1beta/openai` | No |
| `AI_API_KEY` | The AI service's key | **Yes** |
| `AI_MODEL` | The model's name, as AI Studio writes it | No |
| `AI_PROVIDER_NAME` | The company's name, as people read it in Homi and on the privacy page: `Google` | No |

## 1. The AI key for testing

1. Go to [console.cloud.google.com](https://console.cloud.google.com) with the Google account that owns Homi's project. In the project picker choose **New project**, name it `Homi AI test`, and create it. Keep it apart from the "Homi" project, which does the sign-in.
2. Menu → **Billing**. It should say this project has no billing account. **Leave it that way**: with no billing, Google can't charge you, and the free limits apply.
3. Go to [aistudio.google.com](https://aistudio.google.com) with the same account → **Get API key** → **Create API key**, and choose the project `Homi AI test`. (If it isn't in the list, import it there first.) Save the key in your password manager as "Homi AI key (test)".
4. In AI Studio open the page with **rate limits** for this project, and find the newest **Flash-Lite** model. Write down:
    - its exact name, something like `gemini-…-flash-lite`: that's `AI_MODEL`;
    - its requests per day (RPD) on the free tier. Developers report about 500. **If it says much less than 200, stop and tell Claude**: the choice of model depends on it.

Google's free tier is for people aged 18 or over, and not for people in the EU, Switzerland or the UK. People at Google may read what's sent.

## 2. The bot for testing

1. In Telegram, open **@BotFather** (the one with the blue check mark) and send `/newbot`.
2. Give it a name, `Homi test`, and a username that ends in `bot`. Nobody else may have it, so add something of your own.
3. BotFather answers with a key. Save it in your password manager as "Homi bot key (test)", and the username next to it.
4. Send `/setjoingroups`, choose the bot, then **Disable**. Homi works only in private chats.
5. Make the webhook secret in a terminal, and save the result as "Homi webhook secret (test)":

```bash
openssl rand -hex 32
```

## 3. Check that it reads Hebrew well enough

On your own computer, before anything else uses the keys.

1. In `.env.local`, put your seven values in place of the ones already there (they're for the fakes), and **delete the line `TELEGRAM_API_URL`**. If the names aren't there, add them.
2. Run this. It sends about 50 made-up messages, slowly, and takes about 6 minutes:

```bash
npm run assistant:check
```

**Expect** a last line with at least **90%** right and **0 wrong amounts**. Above it are the messages it got wrong. They're made up, so you may paste that output to Claude. It never prints a key.

- **Under 90%, or any wrong amount:** don't go on. Show Claude the output.
- **"Check AI_BASE_URL, AI_API_KEY and AI_MODEL":** one of the three is wrong, most often the model's name.
- **"The allowance is used up":** wait until tomorrow (Google's day ends at 10:00 in Israel, 09:00 for a few weeks a year).

To go back to the fakes later, delete these seven lines and run `npm run setup:local`.

## 4. Put it on the test address

1. Vercel → Homi project → **Settings → Environment Variables**. Add all seven with only **Preview** ticked. Mark the three secret ones **Sensitive**; the `preview-environment` check on each pull request looks for that. **Add all seven in one go**: with only some of them the app refuses to start, and names what's missing.
2. **Never add `TELEGRAM_API_URL` to Vercel.** It points at a fake Telegram, and the app refuses to start with it there.
3. **Deployments → ⋯ → Redeploy** the preview you want to test, or the latest deployment of the `test` branch for the [fixed test address](accounts-setup.md#45-fixed-test-address). Settings only reach new deployments.
4. The test address is behind Vercel's sign-in, so Telegram needs a way in: the **Protection Bypass for Automation** value you already have ([setup guide, 4.6](accounts-setup.md)). Add it to `.env.local` as `VERCEL_AUTOMATION_BYPASS_SECRET`. The next command gives it to Telegram as part of the address, and doesn't print it. It opens only previews and the test address, which hold made-up data.
5. Tell Telegram where Homi is, with the address you're testing:

```bash
npm run telegram:connect -- https://<the preview or test address>
```

**Expect** `@<your test bot> now calls https://…/api/telegram`.

6. Write "hello" to the bot. **Expect** an answer in Hebrew within a few seconds, saying how to connect. No answer: see [If the bot doesn't answer](#if-the-bot-doesnt-answer).
7. Go through the [quickstart](../../specs/016-telegram-assistant/quickstart.md).

A bot calls one address at a time. After testing a preview, run the command again with the fixed test address.

## 5. Release it

Only after the quickstart passes on the test address, and **you've read and approved the privacy page's wording** (`/privacy` there, in Hebrew and English).

1. Repeat parts 1 and 2 for production: a Google project `Homi AI` with its own key, a bot called `Homi`, and a new webhook secret. Save them as "(production)".
2. Vercel: add the seven with only **Production** ticked, the three secret ones **Sensitive**. Then redeploy production. The assistant stays hidden: its switch is off.
3. On your computer, make a file called `.env.assistant-production` in the project's folder, with the production values of `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and `TELEGRAM_WEBHOOK_SECRET`. Git ignores it, like every `.env` file. Then:

```bash
node --env-file=.env.assistant-production scripts/telegram-webhook.ts connect https://<your production address>
```

4. Turn on the switch `assistant` ([release-switches.md](release-switches.md)).
5. In Homi: House settings → Assistant → read the note → Turn on. Each of you: Profile → Telegram → Connect Telegram.
6. Write one message, check what was added, and tap Undo.
7. **The day after**, look at Vercel → **Usage → Fluid Active CPU**. 40 messages should add well under a minute.

## Stop it at once

Either of these is enough. The rest of Homi keeps working, and nothing already added is lost.

- **From your computer.** Telegram stops calling Homi:

```bash
node --env-file=.env.assistant-production scripts/telegram-webhook.ts stop
```

  For the test bot it's `npm run telegram:stop`. Messages people write meanwhile wait at Telegram for up to a day, and arrive if you connect it again before that.

- **Without your computer:** turn the switch `assistant` off in Supabase ([release-switches.md](release-switches.md)). It works from the next message: nothing is read or added, and the screens disappear. Telegram still calls Homi once per message, so if the problem is Vercel's processor time, use the command above too.

One house can also turn it off for itself, in House settings.

## If the bot doesn't answer

1. Run the `connect` command again. It says which bot and which address, or that the key is wrong.
2. In Vercel open the deployment's **Logs** and write to the bot again. What does `/api/telegram` answer?
    - **Nothing shows:** Telegram doesn't reach the app. On the test address, check `VERCEL_AUTOMATION_BYPASS_SECRET`, then connect again.
    - **404:** that deployment doesn't have the seven settings. Redeploy it.
    - **401:** the webhook secret in Vercel isn't the one you connected with. Make them the same, redeploy and connect again.
    - **500:** the log has a line that says what failed, without names or messages. Show it to Claude.
3. If it answers that it couldn't read the message just now, the AI service refused or was slow. The log says why: most often the day's free allowance is used up.

## Change the AI service or model

1. Put the new `AI_…` values in `.env.local` and run `npm run assistant:check`: at least 90%, and no wrong amount.
2. Put them in Vercel, **`AI_PROVIDER_NAME` too**, and redeploy. The note before turning on and the privacy page show that name.
3. If it's another company, tell the houses that use it before you change it: they agreed to the one named in the note. And read its terms: may people read what's sent, and who may use it?

Any service with an "OpenAI-compatible" address works. It has to support answers in a fixed format (`response_format` with a JSON schema).

## If a key leaks

Follow [leaked-secret.md](leaked-secret.md), and replace it:

- **Bot key:** BotFather → `/revoke`, then the new key in Vercel, redeploy, connect. With the old one someone could read new messages and write as the bot.
- **Webhook secret:** make a new one, put it in Vercel, redeploy, connect. With the old one someone could pretend to be a linked Telegram account, if they also knew its number.
- **AI key:** in AI Studio delete it and make another, then Vercel and redeploy. With no billing, the worst is a used-up allowance.

Nobody has to connect their Telegram again after any of these.
