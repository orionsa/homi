# Feature Specification: Houses and members

**Feature Branch**: `002-houses-and-members/spec`

**Created**: 2026-12-07

**Status**: Draft, waiting for the product owner's approval

**Amended**: 2026-12-07 (plan): the house step is finished by creating the house, so it never appears in the setup checklist (FR-005, AC-1.7; research R10).

**Clarified**: 2026-12-07: who may create a house (an allowlist) and how a deleted house is restored (admins for 30 days, then the product owner) (product owner).

**Input**: User description: "Houses and members (phase 1, milestone 1, first item), as described in docs/product/houses-and-members.md and related shared rules in docs/product/00-overview.md, privacy.md and ui-ux.md: after Google sign-in, the first screen offers "Create a house" or "Join a house"; guided house creation (house, you, members — invite adults by link and add kid profiles; money basics, shopping and install/notifications steps belong to later specs); joining by invite link (7-day expiry, admin can cancel, someone already in a house can't join another); roles admin/adult/kid with the permission table; managing members (invite, add kids, change role, remove member keeping history as "former member", always at least one admin, hand over admin before leaving); house settings (name, emoji, cover photo, accent colour) and personal settings (name, photo, colour, language, dark mode); deleting a house (admins only, strong confirmation, soft delete, restorable). Settings for categories, stores, lists, budgets, tags, notifications and quiet hours belong to the specs of those features."

**Sources**: [houses-and-members.md](../../docs/product/houses-and-members.md), [00-overview.md](../../docs/product/00-overview.md), [ui-ux.md](../../docs/product/ui-ux.md), [privacy.md](../../docs/product/privacy.md), [data-model.md](../../docs/architecture/data-model.md) (identity), [spec 001](../001-foundation/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Until now, houses and members exist only as seeded test data. This spec lets real people use Homi with their household:

- someone who signs in without a house can **create** one, in a few short, skippable steps, or **join** one through an invite link;
- each person in a house has a **role** (admin, adult or kid), and the app enforces what each role may do;
- admins **manage members**: invite adults, add kid profiles, change roles, remove members, while history stays intact;
- adults change **house settings** (name, emoji, cover photo, accent colour), and everyone changes their own **profile**;
- an admin can **delete the house**, which can be undone.

It replaces spec 001's "You're not part of a house yet" screen with the choice to create or join a house.

**Actors**

- **Newcomer**: signed in with Google, not (or no longer) a member of any house. Only newcomers whose email is on the allowlist may create a house; anyone may join one with an invite link.
- **Admin**: an adult who manages the house's members. The person who creates a house is its first admin.
- **Adult**: uses the app fully, but doesn't manage members.
- **Kid**: a profile without a login (phase 1). Kids appear in the house but never sign in.
- **Product owner**: reviews and tests every change on a preview link.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Create a house (Priority: P1)

A newcomer signs in and sees two choices: "Create a house" or "Join a house". They choose to create one and are guided through three short steps: **the house** (name, emoji, cover photo, accent colour), **you** (display name, photo, colour) and **members** (invite adults with a link, add kids). Every step except the house name can be skipped. They land on the home screen of their new house, as its admin. Steps they skipped wait for them in a setup checklist on the home screen.

**Why this priority**: Without a house nobody can use any feature. This is the first thing every real household does.

**Independent Test**: On a preview link, sign in as a test user who has no house, create a house with only a name (skipping everything else), and land on its home screen as admin with a setup checklist; then finish one skipped step from the checklist.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** a signed-in person who isn't an active member of any house and whose email is on the allowlist, **When** they land in the app, **Then** they see "Create a house" and "Join a house" (with a short explanation that joining needs an invite link from someone in the house), and sign out, and no other screen is reachable.
2. **AC-1.2** — **Given** the newcomer chose "Create a house", **When** they enter a house name and finish or skip the remaining steps, **Then** a new house exists with them as its only member, with the role admin, and they land on its home screen.
3. **AC-1.3** — **Given** the "house" step, **When** it is shown, **Then** it asks for a name (required, 1–60 characters), an emoji (optional, from an emoji picker), a cover photo (optional) and an accent colour (one of the 6 palettes, default teal), and the screen previews the chosen accent colour at once.
4. **AC-1.4** — **Given** the "you" step, **When** it is shown, **Then** display name and photo are prefilled from their Google account, a member colour is preselected, and they can change or remove each (display name required, 1–40 characters).
5. **AC-1.5** — **Given** the "members" step, **When** the admin creates an invite link or adds a kid, **Then** the link and the kid behave exactly as in User Story 3 (AC-3.1, AC-3.4).
6. **AC-1.6** — **Given** a step other than the house name, **When** the person chooses Skip, **Then** they move to the next step with nothing saved for that step, and the step appears in the setup checklist.
7. **AC-1.7** — **Given** a house with unfinished setup steps, **When** an admin opens the home screen, **Then** a setup checklist card lists those steps; choosing one opens it; finishing it removes it from the list; when no step is left the card disappears (a step added by a later spec brings it back, research R10). The "you" step appears only for the member it belongs to.
8. **AC-1.8** — **Given** someone who quits in the middle of creating a house (closes the app after the house step), **When** they come back, **Then** the house exists and they are its admin, and the steps they didn't finish are in the setup checklist.
9. **AC-1.9** — **Given** an active member of a house, **When** they try to open the create-a-house screen, **Then** they are sent to their house's home screen; a person can't create a second house while they belong to one.
10. **AC-1.10** — **Given** a newcomer whose email is not on the allowlist, **When** they land in the app, **Then** they see only "Join a house" (with the same explanation) and sign out, and a direct attempt to create a house is refused. Adding their email to the allowlist lets them create one on their next visit, without a new release.

---

### User Story 2 - Join a house with an invite link (Priority: P1)

An admin shares an invite link over WhatsApp. The invited adult opens it, signs in with Google, sees which house invited them and who sent it, joins, sets their photo and colour, and lands in the house as an adult.

**Why this priority**: Most households have two adults. Without joining, a house has one person in it and nothing to share.

**Independent Test**: On a preview link, as test admin A create an invite link; in a second browser, sign in as a test user without a house, open the link, join, and land on House A's home screen as an adult; the link no longer works for anyone else.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a valid invite link, **When** a signed-out person opens it, **Then** they are asked to sign in and, after signing in, return to the invite.
2. **AC-2.2** — **Given** a valid invite link and a signed-in person with no house, **When** they open it, **Then** they see the house name and emoji and the name of the admin who created the link, with "Join" and "Not now"; nothing else about the house is shown.
3. **AC-2.3** — **Given** that screen, **When** they choose "Join", **Then** they become an active member of that house with the role adult, the link is used up, and they continue to a short "you" step (display name, photo and colour, prefilled as in AC-1.4, skippable) and then the house's home screen.
4. **AC-2.4** — **Given** an invite link that has expired (older than 7 days), was cancelled, was already used, belongs to a deleted house, or doesn't exist, **When** anyone opens it, **Then** they see one translated message, "This invite link no longer works. Ask for a new one.", and nothing about the house.
5. **AC-2.5** — **Given** a signed-in person who is already an active member of a house, **When** they open any invite link, **Then** they see a translated message that a person can belong to one house only, and they are not added to the other house.
6. **AC-2.6** — **Given** two people who open the same valid link, **When** both choose "Join", **Then** only the first one joins; the second sees the message from AC-2.4.
7. **AC-2.7** — **Given** a newcomer on the "Join a house" choice from AC-1.1, **When** they choose it, **Then** they're told to open the invite link they received (or paste it), and pasting a link leads to the same screens as opening it.

---

### User Story 3 - Admins manage the house's members (Priority: P2)

An admin sees everyone in the house on a members screen. They create and cancel invite links, add and edit kid profiles, make an adult an admin or an admin an adult, and remove members. Removed members disappear from the house, but everything they did stays, shown as "former member". The house always keeps at least one admin.

**Why this priority**: Needed soon after setup (adding the second adult as admin, adding the kids later, removing someone), but a house can start without it because the first steps already allow inviting and adding kids.

**Independent Test**: On a preview link as House A's admin, add a kid, create and cancel an invite, make the test adult an admin and back, remove the kid, and see the removal recorded in the house's history as "former member".

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an admin, **When** they create an invite link, **Then** the app makes a new single-use link valid for 7 days and offers the phone's share sheet (WhatsApp and others) and a "Copy link" button.
2. **AC-3.2** — **Given** an admin on the members screen, **When** they look at pending invites, **Then** they see every unused, unexpired, uncancelled link with who created it and when it expires, and can cancel any of them; a cancelled link stops working at once (AC-2.4).
3. **AC-3.3** — **Given** the members screen, **When** any member of the house opens it, **Then** they see every active member with photo or initials, colour, display name and role; only admins see the invite, add, edit, role and remove controls.
4. **AC-3.4** — **Given** an admin, **When** they add a kid profile (name required, photo, colour, optional birth date) or edit one, **Then** the kid appears in the house as a member with the role kid and no login.
5. **AC-3.5** — **Given** an admin, **When** they change an adult to admin or an admin to adult, **Then** the new role takes effect for that person on their next action, without signing out.
6. **AC-3.6** — **Given** a house with exactly one admin, **When** anyone tries to change that admin to adult or remove them, **Then** it is refused with a message to make another adult admin first. This holds even when two admins act at the same moment: a house is never left without an admin.
7. **AC-3.7** — **Given** an admin, **When** they remove a member (adult, admin or kid) and confirm, **Then** that member disappears from the house's member lists and pickers, everything they created or changed stays, and where history names them it shows their name marked "former member".
8. **AC-3.8** — **Given** a removed member who has a login, **When** they next use the app, **Then** they see the create-or-join screen from AC-1.1 and nothing of the house they left.
9. **AC-3.9** — **Given** an adult or admin, **When** they choose "Leave house" in their personal settings and confirm, **Then** they are removed as in AC-3.7 and see the create-or-join screen. The house's only admin must first make someone else admin (AC-3.6). The only member with a login can't leave; they're pointed to deleting the house instead (User Story 5).

---

### User Story 4 - House settings and my own profile (Priority: P2)

Any adult changes the house's name, emoji, cover photo and accent colour. Everyone with a login changes their own display name, photo, colour, language and look (follow device, light, dark).

**Why this priority**: People will want to fix a typo or change a photo, but nothing is blocked without it.

**Independent Test**: On a preview link as House A's adult, change the house's accent colour and cover photo and see them everywhere; change your own photo and colour and see them on the members screen.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an adult or admin, **When** they change the house's name, emoji, cover photo or accent colour, **Then** the change shows for every member of the house on their next screen, and the accent colour applies across the app at once for the person who changed it.
2. **AC-4.2** — **Given** any signed-in member, **When** they change their own display name, photo or member colour in their profile, **Then** it shows everywhere they appear (avatar, members screen, history).
3. **AC-4.3** — **Given** any signed-in member, **When** they change their language or look, **Then** it behaves as in spec 001 (AC-1.4, AC-1.9).
4. **AC-4.4** — **Given** a photo chosen for a member or a cover photo, **When** it is saved, **Then** it is first made smaller on the phone (under 300 KB), and any member of the house can see it, but nobody outside the house can.
5. **AC-4.5** — **Given** an adult, **When** they try to edit another adult's profile, an admin's profile or a kid's profile, **Then** they can't; only the member themselves changes their own profile, and only admins change kid profiles.

---

### User Story 5 - Delete a house, and undo it (Priority: P3)

An admin deletes the house after a strong confirmation. Nobody can use it any more; members land on the create-or-join screen. Because deleting is never permanent in Homi, the house can be restored.

**Why this priority**: Rare, but the product promises it, and it's the only way out for a house's last member.

**Independent Test**: On a preview link as House B's admin, delete House B by typing its name, land on the create-or-join screen, choose "Restore House B" and see everything as before.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** an admin, **When** they choose "Delete house", **Then** the app explains what happens and asks them to type the house name exactly; the delete button stays disabled until the name matches.
2. **AC-5.2** — **Given** a confirmed deletion, **When** it completes, **Then** the house and everything in it are hidden from everyone at once, all its members with a login see the create-or-join screen on their next action, and its invite links stop working.
3. **AC-5.3** — **Given** a house deleted less than 30 days ago, **When** one of its admins at the time of deletion signs in and still has no house, **Then** the create-or-join screen also offers "Restore <house name>"; choosing it and confirming brings back the house and all its records unchanged, with that person as admin.
4. **AC-5.4** — **Given** a restored house, **When** it comes back, **Then** its members who still have no house are members again with their old roles, and those who meanwhile joined or created another house come back as "former member".
5. **AC-5.5** — **Given** a house deleted 30 or more days ago, **When** its former admins sign in, **Then** no restore is offered in the app; the product owner can still restore it on request, following a written runbook.
6. **AC-5.6** — **Given** an adult who isn't an admin, **When** they look for "Delete house", **Then** it isn't offered, and a direct attempt is refused.

---

### User Story 6 - Each role can do only what it should (Priority: P1)

Whatever path someone uses (the app's screens or a direct request), the app and the database both enforce the role table in [houses-and-members.md](../../docs/product/houses-and-members.md#roles) for everything in this spec.

**Why this priority**: House data is private and roles are the product's promise; a gap here is a security bug, not a missing feature.

**Independent Test**: Automated tests try every action in this spec as admin, adult, a member of another house and a newcomer, and only the allowed ones succeed.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** an adult who isn't an admin, **When** they try to create or cancel an invite, add, edit or remove a kid, change a role or remove a member, **Then** it is refused, both by the app and by the database.
2. **AC-6.2** — **Given** a member of House A, **When** they try to read or change anything about House B (its settings, members, invites or photos), **Then** it is refused and nothing about House B is revealed.
3. **AC-6.3** — **Given** a newcomer, **When** they try to read or change any house's data other than through a valid invite (AC-2.2), **Then** it is refused.
4. **AC-6.4** — **Given** any change in this spec (house created or changed, member added, changed or removed, role changed, invite created, cancelled or used, house deleted or restored), **When** it happens, **Then** it is in the house's audit log with who did it, when, and what changed.

---

### Edge Cases

- **The Google account has no name or picture**: the "you" step starts with the part of the email address before "@" as the display name (trimmed to 40 characters), and initials instead of a photo.
- **A removed member is invited again**: they join as a new member; the old member and its history stay as "former member".
- **The house's only admin wants to leave, and the other members are adults**: they make one of them admin first (AC-3.6), then leave.
- **The only member with a login, in a house that also has kids**: can't leave (AC-3.9); can delete the house.
- **Two admins demote or remove each other at the same moment**: one of the two actions is refused; the house keeps an admin (AC-3.6).
- **An invite link is opened while the house's release switch is off in production**: "page not found", like every unreleased feature (spec 001, AC-7.6).
- **The invite expires while the person is on the "Join" screen**: choosing "Join" shows the AC-2.4 message.
- **Someone opens an invite from a different Google account than the person it was meant for**: whoever joins first becomes the member; the admin can remove them and send a new link.
- **A photo upload fails or the photo can't be read**: a translated message; the rest of the form is kept, and the previous photo (or initials) stays.
- **Very long names** (house, member): limited to 60 and 40 characters; shown truncated with an ellipsis (spec 001 rule).
- **Duplicate names or colours inside a house**: allowed; the colour picker preselects one no active member uses yet, when one is left.
- **A removed member's open tasks**: go back to the open pool. Tasks don't exist yet; the tasks spec implements this rule.
- **Deleting a house whose members are signed in on other phones**: they see the create-or-join screen on their next action, without an error.
- **A deleted house's member creates or joins another house before it is restored**: they stay where they are and come back to the restored house as "former member" (AC-5.4); a former admin who did so no longer sees the restore option.
- **Two former admins restore the same house at the same moment**: it is restored once; the second sees it already restored and lands in it.
- **An allowlisted person is removed from the allowlist**: houses they already created are unaffected; they just can't create another.

## Requirements *(mandatory)*

### Functional Requirements

**Creating a house**

- **FR-001**: A signed-in person who isn't an active member of any house MUST see only the create-or-join screen (and sign out). This replaces spec 001's "not part of a house yet" screen.
- **FR-002**: Only people whose sign-in email is on the allowlist MAY create a house. The allowlist MUST live in each environment's private settings (never in the repository) and MUST be changeable without a code change. Joining by invite MUST stay open to anyone with a valid link.
- **FR-003**: Creating a house MUST ask for a house name (required) and offer an emoji, cover photo and accent palette (optional, default teal), then a "you" step and a "members" step, each skippable.
- **FR-004**: The house MUST exist from the moment the house step is finished, with its creator as its only member and admin, so leaving midway loses nothing.
- **FR-005**: Skipped or unfinished steps MUST appear in a setup checklist card on the home screen until finished: the members step for admins, the "you" step for the member it belongs to. The house step is finished by creating the house, so it is never on the checklist. Later specs add their own steps (money basics, shopping, install and notifications).

**Joining a house**

- **FR-006**: Admins MUST be able to create invite links. Each link MUST be single-use, expire 7 days after it is made, be impossible to guess, and be cancellable by any admin of the house.
- **FR-007**: Opening a valid link MUST show only the house's name and emoji and the inviting admin's name, before and after sign-in, and let a person with no house join as an adult.
- **FR-008**: An invalid link (expired, cancelled, used, of a deleted house, or unknown) MUST show one message that reveals nothing about the house.
- **FR-009**: A person who is an active member of a house MUST NOT be able to join or create another house (one house per person in phase 1).

**Roles and members**

- **FR-010**: Every member MUST have exactly one role: admin, adult or kid. Creators are admins; people who join are adults; kids are added by admins and never have a login.
- **FR-011**: What each role may do MUST follow the role table in [houses-and-members.md](../../docs/product/houses-and-members.md#roles), enforced by the app and by the database. Only admins manage members, roles and invites; admins and adults change house settings.
- **FR-012**: Admins MUST be able to change a member's role between admin and adult. Kids' roles can't be changed in phase 1.
- **FR-013**: A house MUST always have at least one active admin, under any order or timing of changes.
- **FR-014**: Removing a member (by an admin, or leaving by oneself) MUST hide them from the house's lists and pickers while keeping every record they created or changed; history MUST show them as "former member". A removed person with a login MUST lose access to the house at once.
- **FR-015**: The only member with a login MUST NOT be able to leave; they can delete the house instead.

**Profiles and settings**

- **FR-016**: Each signed-in member MUST be able to change their own display name, photo, member colour, language and look. Only admins MUST be able to change kid profiles (name, photo, colour, birth date). No one MAY change another adult's profile.
- **FR-017**: Admins and adults MUST be able to change the house's name, emoji, cover photo and accent palette.
- **FR-018**: Photos MUST be made smaller on the phone before upload (under 300 KB), and MUST be readable only by members of the photo's house.
- **FR-019**: The house time zone stays Asia/Jerusalem and isn't shown or editable in this spec.

**Deleting and restoring a house**

- **FR-020**: Only admins MUST be able to delete a house, after typing its exact name.
- **FR-021**: Deleting MUST be a soft delete: the house and all its records are hidden from everyone and kept, its links stop working, and its members with a login land on the create-or-join screen.
- **FR-022**: For 30 days after deletion, any of the house's admins at the time of deletion who has no house MUST be able to restore it from the create-or-join screen. After 30 days the house stays kept, and only the product owner restores it, on request, following a documented runbook.
- **FR-023**: Restoring MUST bring back the house and its records unchanged; members who meanwhile joined or created another house come back as "former member".

**Shared rules**

- **FR-024**: Every change in this spec MUST be in the house's audit log (who, when, before and after).
- **FR-025**: Every new table MUST follow spec 001's household-table rules (FR-021 to FR-025), and isolation tests MUST prove that no member can read or change another house's data, including its photos and invites.
- **FR-026**: All new screens MUST be in Hebrew and English, mobile-first, built from the shared components; the create-or-join and invite screens are in Hebrew for someone without a house (no member language exists yet, per [ui-ux.md](../../docs/product/ui-ux.md#language-and-layout)).
- **FR-027**: The feature MUST sit behind its own release switch (`houses`): off in production until the product owner approves it, on locally and on previews. While it is off, production keeps spec 001's "not part of a house yet" screen and invite links answer "page not found".

### Key Entities *(full fields; spec 001 had only the minimum)*

- **House**: the container for all household data. Name (1–60 characters), emoji (optional), cover photo (optional), accent palette (one of 6, default teal), time zone (Asia/Jerusalem), deleted (when, by whom).
- **Member**: a person in a house. Login (none for kids), display name (1–40), photo (optional), member colour (1 of 12), role (admin, adult, kid), birth date (kids only, optional), language, look, removed (when, by whom). At most one active member per login.
- **Invite**: a link into one house. Created by (admin), created at, expires at (7 days later), cancelled (when, by whom), used (when, by which member). Single-use.
- **Setup step**: which onboarding steps a house (or member, for the "you" step) has finished.
- **Photo**: a member's or the house's picture, made smaller on the phone, visible only inside its house.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An allowlisted newcomer creates a house (name, emoji and accent colour, skipping photos and members) and reaches its home screen in under 2 minutes on a phone.
- **SC-002**: An invited adult goes from opening the link to the house's home screen in under 1 minute, signing in included.
- **SC-003**: The isolation tests prove zero cross-house reads or changes for every action and every new table in this spec, including photos and invites.
- **SC-004**: The role tests prove that 100% of the actions in this spec succeed for the roles allowed to do them and are refused for every other role.
- **SC-005**: Across every tested order of role changes, removals and leaving (including simultaneous ones), no house ever ends up without an admin.
- **SC-006**: After removing a member or deleting and restoring a house, 100% of the house's records and history are still there.
- **SC-007**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.
- **SC-008**: Every stored photo is under 300 KB.

## Out of Scope

- The onboarding steps "money basics", "shopping" and "install and notifications": added by the finance, shopping and notifications specs, to the same flow and checklist.
- House settings for categories, stores, shopping lists and regular items, budgets, tags and notification defaults; personal notification choices and quiet hours: in those features' specs.
- Notifications about members (for example "Dana joined the house"): notifications spec.
- The Today screen: this spec's setup checklist sits on the placeholder home screen until the Today spec moves it.
- The public homepage and privacy page, and in-app account erasure ("Delete my account"): their own specs ([privacy.md](../../docs/product/privacy.md)).
- Returning a removed member's open tasks to the open pool: the tasks spec (tasks don't exist yet).
- Kids signing in, one person in several houses, changing the house time zone: phase 2 or not planned.

## Assumptions

- **Single-use invite links**, one per invited adult, as in the data model (`used by`, `used at`). A household with two adults needs one link.
- **Joining makes you an adult**; an admin can make you admin afterwards.
- **Google name and picture** prefill the "you" step; the person can change or remove them. The privacy page already lists both as collected.
- **Only admins edit kid profiles**, because adding and managing kids is part of "manage members" in the role table.
- **Leaving the house** is in personal settings, for adults and admins; the product doc mentions it only through "hand over the role before leaving".
- **"Emoji or icon"** for the house means an emoji in phase 1; there is no separate icon set.
- **The setup checklist belongs to the placeholder home screen** in this spec (spec 001's home), and moves to the Today screen in its own spec.
- **Strong confirmation** for deleting a house means typing the house name exactly.
- **Invite message text** for WhatsApp is drafted by the developer and reviewed by the product owner, like all Hebrew copy.
- **Seeded test data** (spec 001, FR-034) stays as it is and gains two test users with no house, one on the test allowlist and one not, for testing creating, joining and the allowlist.
- **The allowlist is a list of email addresses** kept by the product owner in the hosting settings. Those addresses are personal data, so they never appear in the repository, logs or test names.
