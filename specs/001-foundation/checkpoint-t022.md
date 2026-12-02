# Checkpoint after T022: manual test session

Manual testing of T011–T022 was deferred to one session after T022 (decision #33). This is that session's checklist: every manual step those pull requests listed, in the order you'd do them. Then the infrastructure setup that comes next. Tick as you go; anything that fails becomes a follow-up pull request.

## Change log

- 2026-12-01: First version, written with T022.
- 2026-12-02: Signed out, the app is always in Hebrew now (product owner); section 2 updated.

## 1. Set up (about 15 minutes the first time)

Docker Desktop open, then in the repository:

```bash
git checkout main && git pull
```

```bash
npm install
```

```bash
npm run setup:local
```

- [ ] It ends with "Ready" and lists the test logins; no password is printed.
- [ ] Open `.env.local`: copy `TEST_USER_PASSWORD` into your password manager. Every test login uses it.
- [ ] The README's "Test houses and logins" lists names and roles only, no password.

```bash
npm run dev
```

Open `http://localhost:3000` in a browser window narrowed to phone width (or your phone on the same network). To switch the browser's language (Chrome): Settings → Languages, move English or Hebrew to the top, reload.

## 2. Signed out: language and direction (T009, T018)

- [ ] Browser in English, then in Hebrew: `/` sends you to the sign-in screen, in Hebrew, right-to-left, both times.
- [ ] Open `/profile`: you land on `/sign-in?next=%2Fprofile`.

## 3. Sign in (T019)

- [ ] Wrong password for `adult.a@example.com`, then any password for `nobody@example.com`: the same message both times, which doesn't say whether the account exists.
- [ ] Sign in as `adult.a@example.com`: you land on `/profile` (where you were heading).

## 4. Home (T021)

- [ ] Open `/`: Hebrew, right-to-left; "Test House A", "Adult A", and a round avatar "AA" on indigo at the right-hand side.
- [ ] The "Profile" button opens the profile screen.

## 5. Profile: language and look (T022)

- [ ] Press "English": the whole page switches to English, left-to-right, at once (no reload).
- [ ] Sign out, sign in again: still English. Sign in from a second browser or your phone: English there too.
- [ ] Choose "Dark", then "Light": the page follows at once, whatever your device is set to.
- [ ] Choose "Follow device", then switch your computer or phone between light and dark mode: the page follows without a reload.
- [ ] Put Adult A back to עברית and "Follow device" (or run `npm run db:reset` at the end).

## 6. Not part of a house; signing out (T020)

- [ ] Sign in as `nohouse@example.com`: only the "You're not part of a house yet" screen, with the email and a "Sign out" button.
- [ ] Open `/profile` or `/`: back to that screen.
- [ ] Sign out, then press Back: the sign-in screen, never a signed-in page.

## 7. Session ends while typing (T018, T019)

- [ ] Signed in, open `/dev/session-expiry`. Type something.
- [ ] End the session without leaving the page: in Chrome's developer tools → Application → Cookies → `http://localhost:3000`, delete the cookies starting with `sb-`.
- [ ] Press "Save": a warning says the session ended and unsaved changes will be lost. Choose Cancel: you stay, with your text.
- [ ] Press "Save" again and choose OK: sign-in, then back on `/dev/session-expiry`.

## 8. Components and colours (T010, T011, T012) at `/dev/ui`

- [ ] Four buttons; only "Save" is in the accent colour (teal), "Delete" is red.
- [ ] English: the Back arrow points left and sits on the left of its text. Hebrew: everything mirrors.
- [ ] Avatars "דכ" (teal) and "SL" (indigo); a stack of three with "+2"; chips; the "Amount" field with "₪" inside at the start.
- [ ] Press Tab repeatedly: a visible outline moves through the buttons.
- [ ] Dark mode: everything stays readable.
- [ ] Look over the proposed palette and member colours in [pull request #15](https://github.com/orionsa/homi/pull/15). You approve them for good in the gallery (T034).

## 9. Error pages (T009)

- [ ] `/dev/error`: "Something went wrong" (or Hebrew) with "Try again", no technical detail.
- [ ] `/dev/no-such-page`: "Page not found" with a link home.

## 10. Data rules (T013–T017) and local setup (T016)

```bash
npm run test:db
```

```bash
npm run test:integration
```

- [ ] Both pass. The test names say what each proves: isolation between houses, soft delete and restore, the audit trail, the table conventions.
- [ ] Quickstart Scenario 2: add `supabase/migrations/0099_bad.sql` containing `create table identity.forgotten (id uuid primary key, price numeric);`, run `npm run db:reset` then `npm run test:db`. It fails, listing `identity.forgotten: …` problems. Delete the file and run `npm run db:reset` again.

Optional: `npm run test:e2e` runs the end-to-end tests (it builds the app twice; a few minutes). On my Mac the iPhone-engine (WebKit) projects crashed on start, so if that happens to you, CI runs them on every pull request.

## 11. Infrastructure setup

Follow [docs/runbooks/accounts-setup.md](../../docs/runbooks/accounts-setup.md). Notes on what's now built:

- **Supabase (part 2):** the sign-in settings in 2.4 matter now. Email sign-in on in `homi-test` and **off** in `homi-prod`. Redirect URLs ending in `/**` already cover the app's `/auth/callback`. Leave the Data API's exposed schemas at their default (`public`, `graphql_public`): the household schemas stay off the REST API on purpose (decision #34).
- **Google (part 3):** needed for production; optional on test. The sign-in screen shows "Continue with Google" on test only once the provider is switched on there. It always shows it in production.
- **Vercel (part 4):** environment variables per 4.3, with `TEST_USER_PASSWORD` on Preview only, never Production. Wiring and checking previews is T023.
- **Not yet automated:** the hosted databases get these tables only once T024 (test) and T025 (production) apply migrations. Until then a deployed app can show its pages but can't sign anyone into a house. Don't announce production before then.

## 12. Decisions to look over

- **#33:** deferred testing ends with this session; back to testing each pull request.
- **#34:** household data isn't reachable through Supabase's REST API.
- **Initials** are the first letters of the first and last words ("Sam Lee" → "SL"); one letter for a one-word name.
- **Seed member colours:** Admin A 6, Adult A 9, Kid A 12, Admin B 2.
- **`Button` gained an `href`**, for links that look like buttons ("Profile").
- **`/dev/ui` and `/dev/session-expiry`** exist locally and on previews, never in production.
