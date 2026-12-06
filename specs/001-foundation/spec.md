# Feature Specification: Foundation

**Feature Branch**: `001-foundation/spec`

**Created**: 2026-12-01

**Status**: Approved by the product owner on 2026-12-01 (amended the same day after the consistency check)

**Amended**: 2026-12-06: AC-7.3 and FR-043: only fixes for known vulnerabilities are proposed automatically; routine dependency updates are made on purpose (product owner, decision #52).

**Input**: User description: "Foundation (spec 001 of milestone 1). The technical and product groundwork every later Homi feature builds on; no household features yet. Scope: app skeleton running locally and on preview links; local test environment with seeded test users and a test house; sign-in (email + password test users locally and on previews, Google sign-in for production) and sign-out; Hebrew default with English per user and matching layout direction; the first shared UI components with house accent colour and dark mode, and a component gallery (local and preview only); installable as a home-screen app named Homi; platform data rules: soft delete, audit, house isolation; module boundary enforcement; automated checks on every change; test database updated for every change; nightly production backup."

**Sources**: [00-overview.md](../../docs/product/00-overview.md), [ui-ux.md](../../docs/product/ui-ux.md), [architecture.md](../../docs/architecture/architecture.md), [data-model.md](../../docs/architecture/data-model.md), [ui-components.md](../../docs/architecture/ui-components.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Foundation delivers no household feature. It delivers the ground every later feature stands on, so that each later spec only has to describe its own behaviour:

- a person can sign in, see an app shell in Hebrew or English, and sign out;
- every change can be reviewed safely on a preview link with test data, after automated checks pass;
- every screen is built from one shared, themeable component set;
- the app can be installed to a phone's home screen;
- the data rules from the constitution (soft delete, audit, house isolation) are built in once, for every future table;
- production data is backed up every night, readable only by the product owner;
- the repository is public, so no secret ever enters it, and the app is production-ready after every merge.

**Actors**

- **Household adult**: signs in, uses the app in their language, installs it.
- **Product owner**: reviews and manually tests every change on a preview link before it's merged; receives backup failure alerts.
- **Developer** (Claude): builds later features on top of this foundation and must not be able to break its rules unnoticed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in and see the app in my language (Priority: P1)

A household adult opens Homi, signs in, and lands on a simple home screen in Hebrew, laid out right-to-left. They can switch to English (left-to-right) in their profile, and the app remembers the choice. They can sign out.

**Why this priority**: Nothing else can be used or tested without signing in, and every later screen depends on the language and layout direction being right from the start.

**Independent Test**: On a preview link, sign in as a seeded test adult, see the home screen in Hebrew right-to-left, switch to English, sign out, sign in again and see English.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** a signed-out visitor, **When** they open any page of the app, **Then** they are taken to the sign-in screen, and after signing in they return to the page they asked for.
2. **AC-1.2** — **Given** a seeded test adult on a local or preview environment, **When** they sign in with their email and password, **Then** they land on the home screen showing the app name, their house name, and their name and avatar.
3. **AC-1.3** — **Given** a member whose language is Hebrew (the default), **When** any screen is shown, **Then** all text is Hebrew and the layout runs right-to-left (navigation, alignment, back arrows).
4. **AC-1.4** — **Given** a signed-in member, **When** they switch their language to English in their profile, **Then** the whole app immediately shows English, left-to-right, and the choice is still in effect after signing out and in again, including on another device.
5. **AC-1.5** — **Given** a signed-in member, **When** they choose Sign out, **Then** they return to the sign-in screen and pressing Back does not show any signed-in page.
6. **AC-1.6** — **Given** the production environment, **When** the sign-in screen is shown, **Then** it offers only "Continue with Google", and completing Google sign-in signs the person in.
7. **AC-1.7** — **Given** a local or preview environment, **When** the sign-in screen is shown, **Then** it offers email and password sign-in for test users (and Google where configured).
8. **AC-1.8** — **Given** someone signed in who does not belong to any house yet, **When** they land in the app, **Then** they see a friendly "You're not part of a house yet" screen with a sign-out option, and no other screen. (Creating and joining houses is spec 002.)
9. **AC-1.9** — **Given** a signed-in member, **When** they change the theme in their profile between "Follow device", "Light" and "Dark", **Then** the app switches immediately and remembers the choice.

---

### User Story 2 - Review every change safely before it goes live (Priority: P1)

Every proposed change gets automated checks and its own preview link that runs against test data. The product owner opens the link on a phone, signs in as a test user, follows the change's "How to test" steps, and only then approves it.

**Why this priority**: The product owner is accountable for code they can't fully read. Safe, repeatable manual review on a phone is how every later feature gets accepted.

**Independent Test**: Open a small test change; confirm the checks report a result, a preview link appears, test users can sign in on it, and a deliberate rule violation (for example, one module reaching into another's internals) makes the checks fail.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a proposed change, **When** it is opened for review, **Then** automated checks run and report pass or fail separately for: code style, type safety, module boundaries, unit tests, integration tests, end-to-end tests, and a production build.
2. **AC-2.2** — **Given** a proposed change, **When** it is opened for review, **Then** a preview link is posted on the change, and the app on that link uses the test database, never production data.
3. **AC-2.3** — **Given** a proposed change that alters the database structure, **When** it is opened for review, **Then** the alteration is applied to the test database before the preview is used, and if it fails to apply the checks fail.
4. **AC-2.4** — **Given** the test environment, **When** the product owner opens the preview link, **Then** they can sign in as any seeded test user (an admin, an adult, in a test house that also has a kid profile), using test credentials shared with them privately. No credential appears anywhere in the repository.
5. **AC-2.5** — **Given** code in one module that uses another module's internal parts instead of its public entry point, **When** checks run, **Then** the module-boundary check fails and names the offending file.
6. **AC-2.6** — **Given** a developer on a clean checkout with the documented prerequisites, **When** they follow the README's local setup steps, **Then** the app runs locally against a local test database with the same seeded users (their local passwords generated into the developer's private local settings file), and the local database can be reset to the seed state with one command.
7. **AC-2.7** — **Given** a change is approved and merged, **When** the merge completes, **Then** its database alterations are applied to production and the production app is updated.

---

### User Story 3 - One themeable component set, visible in a gallery (Priority: P2)

Every screen is built from a shared set of components. A gallery page shows each component in every variant, in Hebrew and English, light and dark, and with each house accent palette, so the product owner can review the look of the app in one place.

**Why this priority**: Later features reuse these components; getting their look, direction and accessibility right once avoids fixing every screen later. It's not needed for sign-in itself, so it follows P1.

**Independent Test**: Open the gallery on a preview link on a phone; switch language, theme and accent palette; every component re-renders correctly in each combination.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** a local or preview environment, **When** the gallery page is opened, **Then** it shows every component in this first set — Text, Button, IconButton, Chip, Avatar, Card, Input, Checkbox, BottomSheet, Dialog, Toast, EmptyState — with every variant, size and state (including disabled, loading and error where they apply).
2. **AC-3.2** — **Given** the gallery, **When** the viewer switches between Hebrew and English, **Then** every component mirrors correctly (text alignment, icon position, directional icons flipped) with no clipped or overlapping text.
3. **AC-3.3** — **Given** the gallery, **When** the viewer switches between light and dark, **Then** every component uses the matching colours and all text remains readable.
4. **AC-3.4** — **Given** the gallery, **When** the viewer picks a different house accent palette, **Then** accent-coloured elements (primary buttons, selected chips, focus rings) change to that palette, and nothing else does.
5. **AC-3.5** — **Given** the production environment, **When** someone opens the gallery address, **Then** they get "page not found".
6. **AC-3.6** — **Given** any interactive component, **When** used with a keyboard or a screen reader, **Then** it can be reached, operated and announced by name, and its tap area is at least 44 by 44 points.
7. **AC-3.7** — **Given** an Avatar for a member without a photo, **When** it is shown, **Then** it shows the member's initials on their member colour.

---

### User Story 4 - Install Homi to the home screen (Priority: P2)

A household adult adds Homi to their phone's home screen. It shows the Homi name and icon and opens full-screen like a regular app.

**Why this priority**: Installation is required for notifications on iPhone (spec 003) and is how the app will be used every day, but sign-in and review come first.

**Independent Test**: On an iPhone and an Android phone, add the preview or production app to the home screen and open it from there.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an iPhone using Safari, **When** the user chooses "Add to Home Screen", **Then** the icon and the name "Homi" appear on the home screen.
2. **AC-4.2** — **Given** an Android phone using Chrome, **When** the user installs the app, **Then** the icon and the name "Homi" appear on the home screen or app list.
3. **AC-4.3** — **Given** the installed app, **When** it is opened from the home screen, **Then** it opens full-screen without browser address bars, at the sign-in or home screen, with a background colour matching the current theme while loading.

---

### User Story 5 - House data is isolated, never lost, and every change is traceable (Priority: P1)

Every piece of household data belongs to exactly one house. Members of one house can never see or change another house's data. Deleting something hides it but keeps it, so it can be restored. Every change records who made it and when.

**Why this priority**: These are constitution rules. Building them once, before any household data exists, means every later table gets them by default instead of being retrofitted.

**Independent Test**: With two seeded test houses, an automated test suite proves that a member of house A cannot read, change, delete or restore any record of house B through any path; that deleting a record hides it but keeps it; and that each change creates an audit entry.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** two seeded houses A and B, **When** a member of house A requests any record of house B by any means available to a signed-in user, **Then** nothing is returned and nothing is changed.
2. **AC-5.2** — **Given** a household record, **When** a member deletes it, **Then** it disappears from all normal views but is still stored, with who deleted it and when, and can be restored with its original content.
3. **AC-5.3** — **Given** a household record, **When** it is created, changed, deleted or restored, **Then** an audit entry records the house, the record, the action, the changed values before and after, the member who did it, and when.
4. **AC-5.4** — **Given** a new database table for household data added by any later feature, **When** checks run, **Then** they fail if the table lacks house ownership, audit columns, soft-delete columns, isolation rules or the audit trigger.

---

### User Story 6 - Production data is backed up every night (Priority: P3)

Every night, a copy of all production data is encrypted so that only the product owner can read it, and saved in the product owner's private cloud drive, never in the repository or anywhere public. The last 30 copies are kept. A restore has been rehearsed. If a backup fails, the product owner is told.

**Why this priority**: Required before any real household data is stored (constitution), but not needed while only test data exists. It must be done before the first real house is created.

**Independent Test**: Trigger the backup by hand, confirm a new copy appears; restore it into a scratch database and compare record counts; force a failure and confirm an alert arrives.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** the production environment, **When** the nightly schedule runs, **Then** a complete copy of the production data is encrypted with a key only the product owner holds, and stored in the product owner's private cloud drive; no copy, encrypted or not, is stored in the repository, its build outputs or its logs.
2. **AC-6.2** — **Given** more than 30 stored copies, **When** a new copy is saved, **Then** the oldest copies are removed so 30 remain.
3. **AC-6.3** — **Given** a stored copy and the product owner's private key, **When** the documented restore steps are followed into an empty database, **Then** all records are present and match the source; without the private key the copy cannot be read.
4. **AC-6.4** — **Given** a backup run fails, **When** the failure happens, **Then** the product owner receives an email alert the same day.

---

### User Story 7 - Safe to publish, production-ready after every merge (Priority: P1)

The repository is public. Nothing in it can give anyone access to the app, its data or its services. Every merge goes straight to production, so production must always be complete, secure and free of half-built features.

**Why this priority**: A single leaked secret in a public repository, or a half-built screen in production, would undermine trust in the app. These guards must exist before any feature work starts.

**Independent Test**: Try to commit a fake secret and see the checks fail; add a dependency with a known vulnerability and see the checks fail; open production and confirm security headers, no developer pages, no test sign-in, and no unfinished feature; open a preview link while signed out of the hosting account and be refused.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** a proposed change containing anything that looks like a secret (a key, token, password or connection string), **When** checks run, **Then** they fail and name the file and line, without printing the secret.
2. **AC-7.2** — **Given** a fresh copy of the repository, **When** it is inspected, **Then** it contains no credentials of any kind; the example settings file lists only setting names with empty values, and the app refuses to start with a clear message naming any missing required setting.
3. **AC-7.3** — **Given** a dependency with a known high-severity vulnerability, **When** checks run, **Then** they fail; and when a fix for a known vulnerability is published, it is proposed automatically as a change for review.
4. **AC-7.4** — **Given** the production app, **When** any page is requested, **Then** it is served only over a secure connection, with the recommended security headers, and plain-connection requests are redirected.
5. **AC-7.5** — **Given** the production app, **When** someone tries developer pages, test sign-in or a seeded test account, **Then** none of them exist there.
6. **AC-7.6** — **Given** a feature that is merged but not yet approved as finished, **When** someone uses production, **Then** the feature is invisible: no links to it, and its addresses return "page not found"; on preview links it is visible.
7. **AC-7.7** — **Given** an unexpected server error, **When** it happens, **Then** the person sees a friendly, translated message with no technical detail, and the server log records the error without personal data.
8. **AC-7.8** — **Given** repeated failed password sign-in attempts for one email, **When** there have been 5 within 15 minutes, **Then** further attempts for that email are refused, even with the right password, until those failures are 15 minutes old, with a translated "too many attempts" message. Unknown emails are treated the same. *(Changed 2026-12-04 by the product owner, decision #44: the sign-in service's own limit counts the server's address, not the person's.)*
9. **AC-7.9** — **Given** a preview link, **When** someone who isn't signed in to the project's hosting account opens it, **Then** they are refused before reaching the app.

### Edge Cases

- **Wrong email or password**: the sign-in screen shows a clear message in the member's language and doesn't reveal whether the email exists.
- **Expired session**: the next action takes the person to sign-in and back to where they were afterwards; leaving a form with unsaved changes (including through an expired-session redirect) first shows a warning, so typed data is never silently lost.
- **Signed in, no house**: covered by AC-1.8; no screen other than the "not part of a house yet" screen is reachable.
- **A login linked to a member who was removed** (soft-deleted): treated like "no house".
- **Device language is English but member language is Hebrew**: the member's choice wins; before sign-in, the sign-in screen follows the device language, falling back to Hebrew.
- **Mixed-direction text** (an English word or a number inside Hebrew text, such as "₪1,250" or "Wolt"): shown in the correct order and direction.
- **Very long names** (house, member): truncated with an ellipsis, never overflowing their component.
- **Theme "Follow device" while the device switches to dark at night**: the app follows without a reload.
- **Gallery address on production**: "page not found" (AC-3.5).
- **Database alteration fails on the test database**: the change's checks fail and the preview is marked as not ready (AC-2.3).
- **Two open changes both alter the database**: the second is reapplied after the first is merged; noted in architecture as acceptable because work happens one task at a time.
- **Restoring a soft-deleted record whose house was also soft-deleted**: not allowed until the house is restored.
- **Backup storage nearly full**: older copies are pruned first (AC-6.2); the free-tier limits are checked in the plan.
- **A secret is committed despite the checks** (for example pushed past them): the secret is treated as leaked and replaced (rotated) at its provider the same day; removing it from history is not enough in a public repository. The response steps are documented.
- **A required setting is missing on startup** (for example a fresh clone without a local settings file): the app stops with a message naming the missing setting, never starts half-configured (AC-7.2).
- **A release switch is turned on in production by mistake**: turning it off hides the feature again without a redeploy of code.

## Requirements *(mandatory)*

### Functional Requirements

**Access**

- **FR-001**: The app MUST require sign-in for every page except the sign-in screen and its error pages.
- **FR-002**: Production MUST offer Google sign-in only. Local and preview environments MUST offer email and password sign-in for seeded test users, and MAY also offer Google.
- **FR-003**: After sign-in, the app MUST return the person to the page they originally asked for.
- **FR-004**: Signing out MUST end the session on that device and make signed-in pages unreachable without signing in again.
- **FR-005**: A signed-in person who is not an active member of any house MUST see only the "not part of a house yet" screen.
- **FR-006**: Sign-in error messages MUST NOT reveal whether an email address has an account.

**Language and layout**

- **FR-007**: The default language MUST be Hebrew with right-to-left layout; English with left-to-right layout MUST be available.
- **FR-008**: Each member's language MUST be saved with their member profile and applied on every device they use.
- **FR-009**: All user-facing text MUST come from per-language message files; no screen may contain hard-coded text.
- **FR-010**: Layout MUST use start/end directions so every screen mirrors correctly; directional icons MUST flip in right-to-left.
- **FR-011**: Money MUST be shown as ₪ with thousands separators and dates as day/month/year, using the house time zone.

**Profile (minimal, for this spec)**

- **FR-012**: A signed-in member MUST be able to change their own language and theme (Follow device / Light / Dark) from a profile screen. Other profile fields belong to spec 002.

**Components and gallery**

- **FR-013**: The app MUST provide a shared component set containing at least: Text, Button, IconButton, Chip, Avatar, Card, Input, Checkbox, BottomSheet, Dialog, Toast and EmptyState, with the variants and props listed in [ui-components.md](../../docs/architecture/ui-components.md).
- **FR-014**: Colours, type sizes, spacing and corner radii MUST come from shared design tokens, with light and dark sets.
- **FR-015**: The app MUST support a house accent colour chosen from a fixed set of ready-made palettes, each passing readability contrast in both light and dark.
- **FR-016**: The app MUST provide a fixed palette of 12 member colours, each readable as a background for white initials in both themes.
- **FR-017**: A gallery page MUST show every component, variant, size and state, with switches for language, theme and accent palette. It MUST be available locally and on previews, and MUST NOT be reachable in production.
- **FR-018**: Every interactive component MUST be keyboard-operable, have an accessible name, and have a tap area of at least 44 by 44 points.

**Installable app**

- **FR-019**: The app MUST be installable to the home screen on iPhone (Safari) and Android (Chrome) with the name "Homi" and a Homi icon in all sizes those platforms need.
- **FR-020**: When opened from the home screen, the app MUST run full-screen without browser bars, with a loading background matching the theme.

**Data rules (for every household table, now and later)**

- **FR-021**: Every household record MUST belong to exactly one house.
- **FR-022**: A member MUST only be able to read, create, change, delete or restore records of their own house, enforced both in the app's server logic and by the database itself.
- **FR-023**: Deleting a household record MUST hide it while keeping it, recording who deleted it and when; deleted records MUST be restorable. Nothing is ever permanently deleted by the app.
- **FR-024**: Every household record MUST record who created it and when, and who last changed it and when.
- **FR-025**: Every create, change, delete and restore MUST be written to an audit log with the house, record, action, before and after values, member and time.
- **FR-026**: Automated checks MUST fail when a household table is missing any of FR-021 to FR-025.
- **FR-027**: Money MUST be stored as whole agorot; checks MUST fail on any money field stored as a fractional number.

**Module boundaries**

- **FR-028**: Business code MUST be organised in modules, each with one public entry point; automated checks MUST fail when code uses another module's internals.

**Delivery and review**

- **FR-029**: Every proposed change MUST run automated checks for code style, type safety, module boundaries, unit, integration and end-to-end tests, and a production build, each reported separately.
- **FR-030**: Every proposed change MUST get a preview link that uses the test database and the seeded test users.
- **FR-031**: Database alterations in a proposed change MUST be applied to the test database for its preview, and to production only after merge.
- **FR-032**: End-to-end tests MUST run at phone screen size, in both Hebrew and English.
- **FR-033**: The repository MUST document local setup, who the seeded test users are (names and roles, never passwords), how to reset local data, and how to trigger scheduled jobs by hand.

**Test data**

- **FR-034**: Local and test environments MUST contain seeded data: two houses ("Test House A" and "Test House B"); in House A, an admin, an adult and a kid profile; in House B, one admin. Test-user passwords MUST come from each environment's private settings (generated locally; shared privately with the product owner for the test environment), never from the repository.
- **FR-035**: Seeded test users and test sign-in are local and test only; their absence from production is required by FR-045.

**Backups**

- **FR-036**: Production data MUST be copied every night, encrypted with a key only the product owner can decrypt, and stored in the product owner's private cloud drive, keeping the latest 30 copies. No copy may be stored in the repository, its build outputs or logs.
- **FR-037**: The restore steps MUST be documented and rehearsed once before any real household data is stored.
- **FR-038**: A failed backup MUST alert the product owner by email.

**Public repository and production readiness**

- **FR-039**: The repository MUST contain no secrets of any kind: passwords (including test users'), keys, tokens, connection strings or personal data, in any file or in history.
- **FR-040**: All configuration MUST come from environment settings: a private, never-committed local settings file locally, and the hosting providers' secret settings for test and production. An example settings file MUST list setting names only.
- **FR-041**: The app MUST refuse to start when a required setting is missing, naming the missing setting.
- **FR-042**: Automated checks MUST fail on any committed secret, scanning the change and the repository history, without printing the secret.
- **FR-043**: Automated checks MUST fail on dependencies with known high-severity vulnerabilities, and fixes for known vulnerabilities MUST be proposed automatically. Routine updates are made on purpose, not proposed automatically.
- **FR-044**: Production MUST be served only over secure connections, with recommended security headers (strict transport security, content security policy, content-type and framing protection, referrer and permissions policies).
- **FR-045**: Developer pages, test sign-in and seeded users MUST NOT exist in production.
- **FR-046**: Each feature MUST have a release switch: off in production until the product owner approves the finished feature, on locally and on previews. While off, the feature MUST be invisible in production. Switching it off again MUST NOT require a code change.
- **FR-047**: Errors shown to people MUST be friendly and translated, without technical detail; server logs MUST NOT contain personal data, passwords or tokens.
- **FR-048**: Sign-in MUST be rate limited against repeated failed attempts.
- **FR-049**: Preview links MUST be reachable only by people signed in to the project's hosting account.
- **FR-050**: Keys with full database access MUST be used only by server-side scheduled jobs and by the test-data seed script (which never runs in production); never in the browser or in request handling for signed-in users. Automated checks MUST fail on any other use.
- **FR-051**: `main` MUST accept changes only through reviewed pull requests with all checks passing.

### Key Entities *(minimal in this spec; full fields in spec 002)*

- **House**: the container for all household data. In this spec only: name, time zone (default Asia/Jerusalem), accent palette. Created by seeding; creation by users comes in spec 002.
- **Member**: a person in a house, optionally linked to a login. In this spec only: display name, photo (optional), member colour, role (admin, adult, kid), language, theme preference.
- **Audit entry**: one change to one household record: house, record, action, before and after values, member, time.
- **Backup copy**: a dated copy of all production data, encrypted for the product owner only.
- **Release switch**: per feature, whether it is visible in a given environment.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A seeded test user goes from opening a preview link to the signed-in home screen in under 30 seconds on a phone.
- **SC-002**: Every component in the gallery passes visual review in all 4 language/theme combinations and every accent palette, with zero clipped, overlapping or wrongly mirrored elements.
- **SC-003**: Every proposed change shows check results and a working preview link within 15 minutes of being opened.
- **SC-004**: The house-isolation test suite proves zero cross-house reads or changes, across every path available to a signed-in user.
- **SC-005**: A rehearsed restore of the latest backup recovers 100% of records, from a copy no older than 24 hours.
- **SC-006**: A developer gets the app running locally from a clean checkout in under 15 minutes of work, following only the README.
- **SC-007**: On one iPhone and one Android phone, the installed app opens full-screen with the Homi name and icon.
- **SC-008**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.
- **SC-009**: A full scan of the public repository, including its entire history, finds zero secrets.
- **SC-010**: Production passes an independent security-header check with no missing recommended headers.
- **SC-011**: After every merge, production contains zero visible unfinished features.

## Out of Scope

- Creating houses, inviting and managing members, and full personal settings (spec 002).
- Notifications, notification permission and the install step inside onboarding (spec 003).
- Any household feature: tasks, events, shopping, finance, documents (later specs).
- The Today screen content (spec 007); this spec shows a placeholder home only.
- Google Calendar (phase 2).

## Assumptions

- **The repository is public** (product owner's decision, constitution principle VIII).
- **Accounts the product owner creates** (with step-by-step guidance during implementation): a public GitHub repository, a Vercel project, two Supabase projects (test and production), and a Google Cloud OAuth client. All free tiers.
- **Backup storage**: the product owner's own Google Drive (free, private, the same Google account used for sign-in). The product owner creates an encryption key pair; the private key stays in their password manager and never reaches any service. Alerts use GitHub's standard failure emails to the repository owner.
- **Sharing test credentials**: the test-environment passwords are shared with the product owner through their password manager, not through chat, email or the repository.
- **Accent palettes**: 6 ready-made palettes in phase 1; exact colours proposed in the plan and approved in the gallery.
- **Icon**: the Homi logo in `docs/brand/` (decision #35), chosen before T035; no placeholder is needed.
- **Placeholder home screen**: shows the app name, house name, member name and avatar, a link to the profile screen, and sign out. It is replaced by the Today screen in spec 007.
- **Sign-in screen before sign-in** follows the device language, falling back to Hebrew.
- **One house per user** (phase 1); a login is linked to at most one active member.
- **Hebrew copy** for the few screens in this spec is drafted by the developer and reviewed by the product owner in the preview.
