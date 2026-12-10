# Contract: routes

Every address the app answers in this spec. Anything not listed returns "page not found".

| Route | Who | Environments | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/` (signed out) | Anyone | All | Since spec 004: the public homepage (`/welcome`, shown without a redirect). Signed in, `/` is the app's home as before, and `/welcome` redirects there. | 004 AC-1.1, 1.2 |
| `/privacy` | Anyone | All | Since spec 004: the privacy policy; Hebrew before sign-in, the member's language after. Contact address from `HOMI_CONTACT_EMAIL`. | 004 AC-2.1–2.3 |
| `/terms` | Anyone | All | Since spec 004: the terms of use; Hebrew before sign-in, the member's language after. Contact address from `HOMI_CONTACT_EMAIL`. Linked from the homepage and from sign-in, which says signing in is agreeing to them. | 004 AC-5.1–5.3 |
| `/sign-in` | Signed out | All | Google button (all envs where configured); email + password form only when `HOMI_ENV` ≠ `production`. Accepts `?next=` (same-site paths only). Signed-in visitors are redirected to `/`. After 5 wrong passwords for one email within 15 minutes, that email is refused with "too many attempts" until they're 15 minutes old. | AC-1.1, 1.2, 1.6, 1.7, 7.5, 7.8 |
| `/auth/callback` | Signed out | All | Completes Google sign-in, then redirects to `next` or `/`. | AC-1.6 |
| `/sign-out` (POST) | Signed in | All | Ends the session on this device; redirects to `/sign-in`; pages send `Cache-Control: no-store`, so Back doesn't show them. Refuses a post from another site: the `Origin` header must name the host the request was sent to (`src/lib/same-site.ts`), so it works at any address the app is opened at. | AC-1.5 |
| `/` | Member | All | Placeholder home: app name, house name, member name and avatar, links to Profile, Sign out. | AC-1.2 |
| `/profile` | Member | All | Language (he / en) and theme (system / light / dark). Saves to the member; applies immediately. | AC-1.4, 1.9 |
| `/no-house` | Signed in, no active member | All | "You're not part of a house yet" + Sign out. Every other route redirects here for such users. | AC-1.8 |
| `/dev/ui` | Signed in or not | Local, test | Component gallery: every component in every variant, size and state, with language, theme and palette switches. The switches are in the address, `?lang=he|en&theme=system|light|dark&palette=<id>` (any of them; unknown values are ignored), and override the visitor's own settings on this page only (decision #47). `notFound()` in production, where the switches do nothing. | AC-3.1–3.7, 3.5 |
| `/dev/error` | Signed in or not | Local, test | Fails on purpose to show the friendly, translated error page (used by the e2e test). `notFound()` in production. | AC-7.7 |
| `/dev/session-expiry` | Signed in | Local, test | A form for checking the expired-session flow (warning, sign in again, back to the same page). Saves nothing. `notFound()` in production. | Edge case "expired session" |
| `/manifest.webmanifest` | Anyone | All | Name "Homi", standalone, icons, theme colours. Start address `/` (sign-in when signed out). | AC-4.2, 4.3 |
| `/icons/*.png`, `/apple-icon.png` | Anyone | All | Home-screen icons: 192 and 512 px, plain and maskable, for the manifest; 180 px for iPhone, linked from every page. | AC-4.1, 4.2 |
| `POST /api/jobs/[job]` | Supabase Cron | All | Requires the `Authorization: Bearer <JOB_SECRET>` header (constant-time compare), checked first: wrong or missing → 401, even for unknown jobs. Unknown job → 404. Otherwise runs it and records it in `platform.job_runs`: 200 `{job, status: "ok"}`, or 500 `{job, status: "error"}` (the reason only in the log). Never cached. Jobs in this spec: `heartbeat`. | FR-033 |
| `GET /api/health` | Anyone | All | `200 {"status":"ok"}`, with no details. For uptime checks. | — |

**Rules for all routes**

- Authentication runs in the request proxy. Unauthenticated requests to protected routes redirect to `/sign-in?next=<path>`.
- In production, the request proxy answers "page not found" for every `/dev/` address, listed here or not, before anything else runs; each developer page's own `notFound()` is a second check (AC-7.5).
- Every page response carries the security headers from [research.md](../research.md) R13.
- Pages of unreleased features call `notFound()` in production (release switches, R11).
