# Contract: environment variables

Every setting the app and its workflows read. Values never appear in the repository; `.env.example` lists the names only. `src/lib/env.ts` validates them at startup and stops with a message naming anything missing (FR-041).

## App (Next.js)

| Variable | Browser? | Local | Test (Vercel Preview) | Production | Notes |
| --- | --- | --- | --- | --- | --- |
| `HOMI_ENV` | No | `local` | `test` | `production` | Drives test sign-in, `/dev`, release switches |
| `NEXT_PUBLIC_APP_URL` | Yes | `http://localhost:3000` | unset: Vercel's branch address `VERCEL_BRANCH_URL` (on `test`, the fixed test address), else `VERCEL_URL` | production URL | Required unless `VERCEL_BRANCH_URL` or `VERCEL_URL` is present. Used in links the app sends out (invites, Google sign-in) |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | from `supabase status` | homi-test URL | homi-prod URL | Public by design |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | from `supabase status` | homi-test key | homi-prod key | Public by design; safe because of RLS |
| `DATABASE_URL` | No | local Postgres | homi-test pooler (transaction mode) | homi-prod pooler (transaction mode) | Secret |
| `SUPABASE_SERVICE_ROLE_KEY` | No | from `supabase status` | homi-test | homi-prod | Secret; used only by jobs and the seed script |
| `JOB_SECRET` | No | generated | random | random | Secret; checked by `/api/jobs/*` |
| `HOMI_CONTACT_EMAIL` | No | optional | optional | the Homi contact address | Shown on the privacy page (spec 004). Personal data, so never in the repository. Without it the page says no address is set |
| `TEST_USER_PASSWORD` | No | generated | random, shared privately with the owner | **must not be set** | Startup fails if set in production |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Yes | optional (`npm run vapid-keys`) | the Preview pair | the Production pair | Spec 008. Browsers subscribe with it. Public. All three push settings are required in production and on previews; locally all three or none (a warning without them) |
| `VAPID_PRIVATE_KEY` | No | optional | the Preview pair | the Production pair | Secret, Sensitive on Vercel; signs every push. docs/runbooks/push-keys.md |
| `VAPID_SUBJECT` | No | optional | the fixed test address | production URL | The app's https address, which push services may use to reach the sender. Spec 011: previews also read the fixed test address from it, for Google's round trip |
| `HOMI_FAKE_PUSH` | No | not set (the browser tests set `1`) | not set | not set | Spec 008, T006. `1` accepts pushes without sending them anywhere, so the browser tests never call Google or Apple. Refused anywhere but a local run |
| `GOOGLE_DRIVE_CLIENT_ID` | No | the fake Google's (`npm run setup:local`) | the "Homi Drive" client | the same client | Spec 011. Optional everywhere, but all three Google settings or none; without them there's no export to Google Sheets. accounts-setup.md, part 9 |
| `GOOGLE_DRIVE_CLIENT_SECRET` | No | generated | that client's secret | the same | Secret, Sensitive on Vercel |
| `GOOGLE_TOKEN_KEY` | No | generated | its own key | its own, different key | Secret, Sensitive on Vercel. 32 random bytes in base64; encrypts each adult's access to their Drive and signs the round trip to Google |
| `GOOGLE_ACCOUNTS_URL`, `GOOGLE_API_URL` | No | the fake Google's address | not set | not set | Spec 011. Where the fake Google is (`npm run fake:google`); both or none. Refused anywhere but a local run |
| `TELEGRAM_BOT_TOKEN` | No | generated, for the fake Telegram | the test bot's key | the production bot's key | Spec 016. Secret, Sensitive on Vercel. Optional everywhere, but all seven assistant settings or none. docs/runbooks/assistant.md |
| `TELEGRAM_BOT_USERNAME` | No | the fake bot's | the test bot's | the production bot's | Without `@`. In the link that opens the bot |
| `TELEGRAM_WEBHOOK_SECRET` | No | generated | its own | its own, different | Secret, Sensitive on Vercel. Telegram sends it with every call |
| `AI_BASE_URL` | No | the fake AI's address | the AI service's OpenAI-style address | the same | Must start with `https://` outside a local run |
| `AI_API_KEY` | No | generated | the test project's key | the production project's key | Secret, Sensitive on Vercel |
| `AI_MODEL` | No | `fake` | the model's name | the same | Measured with `npm run assistant:check` before it changes |
| `AI_PROVIDER_NAME` | No | the fake's | the company's name, "Google" | the same | Shown in the note before turning on and on the privacy page |
| `TELEGRAM_API_URL` | No | the fake Telegram's address | not set | not set | Where the fake Telegram is (`npm run fake:telegram`). Refused anywhere but a local run |

`VERCEL_AUTOMATION_BYPASS_SECRET` isn't read by the app: only `npm run telegram:connect` uses it, from the owner's computer, for an address behind Vercel's protection.

## GitHub Actions secrets and variables

| Name | Kind | Used by | Notes |
| --- | --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Secret | migrate jobs | Supabase CLI personal token. `migrate-test` also uses it to read `homi-test`'s API keys and pooler address, so they aren't stored again in GitHub |
| `SUPABASE_TEST_PROJECT_REF`, `SUPABASE_PROD_PROJECT_REF` | Variable | migrate jobs; the test one also by the `preview-environment` check | Project ids (not secret) |
| `SUPABASE_TEST_DB_PASSWORD`, `SUPABASE_PROD_DB_PASSWORD` | Secret | migrate and backup jobs | |
| `TEST_USER_PASSWORD` | Secret | seeding the test project and checking its logins | Same value as on Vercel Preview |
| `BACKUP_AGE_PUBLIC_KEY` | Variable | backup | Public key; the private key never leaves the owner |
| `BACKUP_RCLONE_CONFIG` | Secret | backup | rclone config with the Drive token (`drive.file` scope) |
| `VERCEL_READ_TOKEN` | Secret | preview checks (T023) | Vercel token used only for read calls to confirm Preview settings point at `homi-test`; never prints secret values. Vercel tokens can't be restricted to read-only, so it's limited by account scope and expiry instead |

## Supabase project settings (not variables, configured once per project)

| Setting | Local / Test | Production |
| --- | --- | --- |
| Email + password sign-in | On | **Off** |
| Google sign-in | Optional on test | On |
| Redirect URLs | localhost, `*.vercel.app` previews of this project | production URL only |
| Cron jobs | `heartbeat` every 6 hours (test; the schedule exists locally but sends nothing) | `heartbeat` every hour |
| Vault `homi_app_url` | the fixed test address (test); not set locally | production URL |
| Vault `homi_job_secret` | same value as Vercel Preview `JOB_SECRET` (test); not set locally | same value as Vercel Production `JOB_SECRET` |
| Vault `homi_vercel_bypass` | Vercel's Protection Bypass for Automation secret (test); not set locally | **not set** |

The Vault values are read only by `platform.call_job` (migration `0004_cron_heartbeat.sql`). Setup: `docs/runbooks/accounts-setup.md`, part 4.6.
