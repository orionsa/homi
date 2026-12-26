# Implementation Plan: Google Calendar sync

**Branch**: `claude/elegant-allen-vceqyh` (planning); then each task or batch into `main` | **Date**: 2026-12-26 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/013-calendar-sync/spec.md` (approved by the product owner 2026-12-26, with every "default assumed" point accepted).

**Status**: Waiting for the product owner: the Google check (first row of "Owner actions") and approval of this plan.

## Summary

An adult connects Google Calendar once. Homi makes a "Homi" calendar in their account and keeps it equal to their accepted appointments and the events they take part in. It goes one way.

**The open question first (R1).** The spec asked whether Google counts this permission as "sensitive". Google's pages don't say; only your Google Cloud screen shows it. One developer reports that it's listed as non-sensitive, which would mean no review and no warning. **Please check it before we write the tasks.** The design is the same either way; the answer decides whether a Google review or a warning screen comes with it.

**How:**

- **The same Google client as the export, with a permission of its own** (R2). No new settings in Vercel.
- **Homi compares instead of recording each change** (R3). It asks what should be in the calendar, looks at what was sent, and sends the difference. No path that changes an appointment can be forgotten, and an outage heals itself.
- **Right after each change, and every 5 minutes as a safety net** (R4). Saving never waits for Google.
- **No duplicates** (R5): Homi chooses each entry's id and saves it before calling Google.
- **Lost access and a deleted calendar are told at once, an outage after 24 hours** (R7, R8).
- **Disconnecting, leaving, being removed, deleting the house and erasing** stop syncing at once and remove the calendar right after, with retries for up to 24 hours (R9).
- **Behind a new `calendar` release switch** (R12).

Details: [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/calendar-entry.md](contracts/calendar-entry.md), [contracts/google-module.md](contracts/google-module.md), [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: unchanged. **No new package.**

**Storage**: three new tables in `google`, one notification type, one release switch; four migrations. No files.

**External service (new)**: Google Calendar API, free, no billing account (R13; decision #107)

**Testing**: Vitest (rules; integration against the fake Google, with a random-sequence test for SC-003), pgTAP (own-member rules, the token table), Playwright (phone and desktop, he and en), a production-mode release-gate test. Test names start with `013 AC-x.y`.

**Target Platform**: as before: phones and computers, from 320 px wide

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**: 95% of changes in Google within 1 minute, all within 10 (SC-002); saving no slower (SC-004); a first sync of 100 entries within a minute

**Constraints**: free tiers; the token never in a browser, a log or the audit log; backward-compatible migrations; `main` releasable after every merge

**Scale/Scope**: 2–3 houses, a few adults each, tens to a few hundred entries per adult. One new screen, one action, one job, two reads in `tasks`.

## Constitution Check

*GATE: passed before research, and checked again after the design.* (Constitution 3.1.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents | The accepted defaults go into tasks.md, notifications.md and privacy.md with this plan, each with a change-log line. | Pass |
| II. Module boundaries | All new code and tables are in `google`, which the constitution already names for Calendar sync. It calls `tasks` and `notifications` through their index files. `tasks` doesn't know about Google. No event bus or queue. | Pass |
| III. Data safety | House isolation, audit columns and soft delete on all three tables, with own-member rules on top. Hard delete only on the erasure path. Times in UTC, days in house time. | Pass, see the note |
| IV. Every criterion tested | All 39 criteria get an automated test against the fake Google and a quickstart step. | Pass |
| V. Simplicity and zero cost | No package, no new setting, one free service with a decision-log entry, one job. | Pass, if R1's check says non-sensitive |
| VI. Mobile-first, Hebrew-first, one design system | One screen from `@/ui`, in he and en. | Pass |
| VII. Reviewable by a human | One task per pull request, or a batch when you call `/batch-tasks`. | Pass |
| VIII. Public repository, production-ready | Behind the `calendar` switch. No new secret. Migrations only add, or extend a function. | Pass |

**Note on III:** when someone erases their account while Google is unreachable, Homi keeps that one connection, with its encrypted access, for up to 24 hours to remove the calendar, then deletes it for good. AC-6.2 and AC-6.3 ask for this.

## Flagged for the owner

What the spec doesn't settle and this plan decides. Tell me if you want any of them otherwise.

1. **Timed entries show you as busy, all-day ones as free** (R6), as Google does for entries made by hand.
2. **An event with a start and no end also lasts 1 hour** (R6). The spec says so only for appointments.
3. **Any save in Homi replaces the whole entry** (R5). A colour, note or reminder you added to one of Homi's entries in Google is lost then. Entries you add yourself are never touched.
4. **Connecting with a different Google account** removes the "Homi" calendar from the first one (R2).
5. **Starting again after deleting the calendar** goes through Google's permission screen again (R7).
6. **In a rare case an empty second "Homi" calendar can appear**: if Google makes the calendar but its answer never reaches Homi (R5). It can be deleted by hand.
7. **Removing Homi in your Google account ends everything at once**: Calendar, Sheets, and the nightly backup if that account holds it (R2). Test with another account. Disconnecting inside Homi affects only the calendar.
8. **After 6 months without a single change**, Google may drop the access, and the adult is asked to connect again (R13).

## Project Structure

### Documentation (this feature)

```text
specs/013-calendar-sync/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/routes.md, calendar-entry.md, google-module.md
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks, after approval
```

### Source Code (repository root)

```text
supabase/migrations/                            # four, see data-model.md
supabase/tests/google_calendar.test.sql         # new

src/
├── lib/release-switches.ts                     # FEATURES += "calendar"
├── lib/calendar/sync-after.ts                  # after a change
├── lib/jobs/googleCalendarSync.ts, registry.ts
├── modules/google/
│   ├── client/                                 # six calls; consent and settings for two permissions
│   ├── rules/calendar-entry.ts, calendar-diff.ts, calendar-failure.ts, state.ts, token-crypto.ts
│   ├── commands/calendar/                      # connect, sync, remove, failures
│   ├── commands/release.ts, erase.ts, disconnect.ts
│   └── queries/calendar-screen.ts
├── modules/tasks/queries/personal-calendar.ts
├── modules/notifications/rules/catalog.ts, messages.ts
├── app/google/                                 # what the round trip is for
├── app/(app)/(shell)/profile/google-calendar/  # the screen and its action
├── app/(app)/(shell)/profile/, members/, settings/house/   # the card; release and removal
├── app/(app)/(shell)/tasks/, events/, notifications/       # sync after a change
└── app/api/notifications/[id]/action/route.ts

messages/he.json, en.json
tests/fakes/google-server.ts                    # calendars
tests/integration/google-calendar-*.test.ts, tests/e2e/google-calendar.spec.ts, tests/e2e/production/
docs/runbooks/accounts-setup.md, account-erasure.md
```

**Structure Decision**: unchanged. No new module.

## Build order (input for `/speckit-tasks`)

1. **Database and rules:** the first migration with its database tests, the switch, isolation tests, and the pure rules with unit tests.
2. **What belongs in the calendar:** the two reads in `tasks`, tested on every status, series, rotation and event kind.
3. **Connecting and the calendar itself** (US1): the fake Google's calendars, the six calls, the round trip, the screen, making the calendar; the runbook part. **Your Google Cloud setup, and R14's checks with real Google.**
4. **Syncing** (US1–US4): compare and send, after a change and by the job; the first sync; the random-sequence test.
5. **When it stops** (US5): the notification, its setting, the failure rules.
6. **Stopping and leaving** (US6): disconnecting, leaving, removal, deleting the house, erasure and its runbook section.
7. **Privacy page, the isolation and secret sweep, the release gate.**
8. **Release:** you run the quickstart with real Google and turn on `calendar`.

Steps 1–2 can be tested without Google. Disconnecting (6) comes after connecting (3), but nobody in production can connect until you turn the switch on.

## Owner actions (things only you can do)

| When | What |
| --- | --- |
| **Now, about 5 minutes** | At console.cloud.google.com, with the **Homi** project selected: **APIs & Services → Library → Google Calendar API → Enable**. Then **Google Auth Platform → Data access → Add or remove scopes**, filter for `calendar.app.created`, tick it and choose **Update**. See which heading it appears under. **Non-sensitive:** choose **Save** and tell me. **Sensitive or restricted:** leave without saving and tell me (R1). |
| With this plan | Approve it, including flagged points 1–8. |
| Step 3 | Connect a real Google account on the preview, and run R14's three checks. |
| Each task or batch | Run its "How to test", then merge. |
| Step 8 | Run the quickstart, then turn on `calendar` in production. |

## Risks

| Risk | Mitigation |
| --- | --- |
| Google counts the permission as sensitive | Checked by you before any task is written (R1). |
| Google behaves differently from what other developers report | Three checks with real Google in step 3, before the sync is built. Restoring a deleted entry has a second way that doesn't depend on it (R5). |
| Duplicates or missing entries | Ids saved before calling, one sync at a time per adult, and a random-sequence test (SC-003). |
| The access leaks | The export's protection, with its tests extended to the calendar's token (R10). |
| Too much database traffic for the free plan | One small hash per adult per check; the list is read only after a change (R3). |
| A calendar is left behind after someone leaves | Retried for 24 hours; the disconnect screen says it may have to be deleted by hand (R9). |
| Two open pull requests with migrations | Spec 012's T016 also has one. Whichever comes second takes the next number. |

## Complexity Tracking

No deviation from the constitution.
