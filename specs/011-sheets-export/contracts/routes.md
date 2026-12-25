# Contract: addresses and actions

Everything here needs the `export` switch (and `finance`). While it's off in production, each page answers page-not-found and each action refuses.

## Pages

| Address | Who | What |
| --- | --- | --- |
| `/money/export` | Adults | **The export screen** (spec, User Stories 1, 3, 4). It shows: what's exported and where; the connected Google account or "Not connected"; Export now; the latest spreadsheet's link; Keep it up to date; when it was last updated and how that went; Disconnect. Opened from Money settings, the delete-house screen and the notification. Kids and other houses get "not found" (AC-6.1). |

Money settings (`/money/settings`) gets a row "Export to Google Sheets" that opens it. The delete-house screen gets "Export the money to Google Sheets first" (AC-5.1).

## Google's round trip (route handlers, no page)

| Address | Method | What |
| --- | --- | --- |
| `/google/connect` | GET | **Starts the connection.** For a signed-in adult only (otherwise not found). It sets two HTTP-only, `SameSite=Lax`, 10-minute cookies: the PKCE verifier and a random value. Then it redirects to Google with `drive.file openid email`, `access_type=offline`, `prompt=consent select_account`, and a `state` signed with HMAC that holds that random value, the member who started and the address to come back to (research R3). Opened at another of the deployment's addresses, it first goes to the app's own address, so the cookies are where Google's answer ends. |
| `/google/callback` | GET | **Finishes it.** It checks `state`'s signature and age, and that its random value matches the cookie, and that the same member is still signed in. It exchanges the code with the verifier and the client secret, encrypts the refresh token, and saves the connection and token through `google.connectDrive`. Then it clears both cookies and redirects to `/money/export`, which says "Connected as <address>" (AC-1.2). When Google answers `error=access_denied`, or the check fails, it redirects to `/money/export?connect=cancelled` with nothing saved (AC-1.3). |
| `/google/callback` on the fixed test address, for another preview | GET | **Passes the code on** (test environment only): if `state` is validly signed and names a preview on the project's own pattern (`https://homi-git-*-<scope>.vercel.app`), it redirects to that preview's `/google/callback` with the same `code` and `state`. Anything else is refused. Production and local never pass codes on. |

- Both answer "not found" without the Google settings, and where `export` or `finance` is off.
- `/google/callback` is a public address for the request proxy, because the passing on needs no Homi sign-in, and so that Google's code never lands in a `/sign-in?next=` address. It checks the signed-in adult itself before using the code.
- A preview finds the fixed test address in its `VAPID_SUBJECT` (docs/runbooks/push-keys.md). Its own address can't tell it: with a long branch name Vercel shortens the address.
- Neither is cached (`no-store`) or tells the next page its address (`no-referrer`). Only Google's short error code is logged.

The browser's security policy is unchanged: "Connect Google Drive" is a plain link, and only Homi's server talks to Google.

## Server actions (`src/app/(app)/(shell)/money/export/actions.ts`)

Each validates its input with Zod, runs as the signed-in adult, and calls the `google` module.

| Action | Input | What |
| --- | --- | --- |
| `exportNowAction` | none | Starts a run (`google.startExport`) and answers at once. The work continues after the response (research R8). A refusal (a run already going, the account disconnected meanwhile) gives no message of its own: the screen is drawn again and shows why. |
| `setKeepUpToDateAction` | `{ on: boolean }` | Turns "Keep it up to date" on or off for the latest spreadsheet (AC-3.1, AC-3.5). Turning it on clears a stopped state and withdraws a waiting failure notification. |
| `disconnectDriveAction` | none | Ends the connection and empties its token (AC-6.5). Google isn't asked to revoke it (research R4). |

## Job

| Name | Schedule | What |
| --- | --- | --- |
| `google-sheets-refresh` | Hourly at minute 45 (migration 0042) | Refreshes up to 20 spreadsheets due tonight (research R9). It runs its own transactions. In production it does nothing while `export` is off. Locally: `npm run job -- google-sheets-refresh`. |

## Settings (`src/lib/env.ts`, `.env.example`)

| Name | Where | Rule |
| --- | --- | --- |
| `GOOGLE_DRIVE_CLIENT_ID` | Vercel Production and Preview; optional locally | The "Homi Drive" client's id. Without the three settings, the export screen says export isn't set up here and offers nothing else; the app still starts, so a merge never breaks production. The release notes check they're set before `export` is turned on. |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Same | Secret. |
| `GOOGLE_TOKEN_KEY` | Same; a different value per environment | Secret. 32 random bytes, base64. Encrypts refresh tokens and signs `state`. |
| `GOOGLE_ACCOUNTS_URL`, `GOOGLE_API_URL` | Local and tests only | Point at the fake Google (research R13). The app refuses to start with them set in production or on previews. |
