# Feature Specification: Public homepage and privacy page

**Feature Branch**: `004-public-pages/spec-and-pages`

**Created**: 2026-12-09

**Status**: Spec and implementation in one pull request, at the product owner's request (2026-12-09): a small, self-contained change. The owner approves both, and the privacy wording, in that pull request.

**Input**: "Piece 1" of [privacy.md](../../docs/product/privacy.md): the public homepage and privacy page Google needs before it lets any Google account sign in, plus erasing an account by email until erasing in the app exists.

**Sources**: [privacy.md](../../docs/product/privacy.md), [ui-ux.md](../../docs/product/ui-ux.md#language-and-layout), [accounts-setup runbook, 3.4](../../docs/runbooks/accounts-setup.md#34-publish-the-app-once-the-homepage-and-privacy-page-are-live), [constitution](../../.specify/memory/constitution.md).

## Overview

Google keeps Homi's sign-in in **Testing** (only listed testers can sign in, and the backup's Drive access expires every 7 days) until the app has a public homepage and a public privacy policy. This spec adds both, and the written procedure for erasing an account on request.

Who may **create** a house doesn't change: it's the allowlist from spec 002 ([house-creators runbook](../../docs/runbooks/house-creators.md)). Anyone else who signs in can only join a house with an invite link.

**Actors**

- **Visitor**: anyone, signed out, including Google's reviewers.
- **Member**: signed in, with a house.
- **Product owner**: handles erasure requests by email.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The homepage (Priority: P1)

A visitor opening Homi's main address sees what Homi is, a **Sign in** button and a **Privacy** link. Members keep going straight to the app.

**Acceptance criteria**

- **AC-1.1** Signed out, the main address (`/`) shows the homepage, in Hebrew, without a redirect: "Homi", one short line and paragraph, **Sign in** (to `/sign-in`) and **Privacy** (to `/privacy`).
- **AC-1.2** Signed in, the main address is the app's home, as before; `/welcome` (the homepage's own address) sends them there.

### User Story 2 - The privacy page (Priority: P1)

Anyone can read the privacy policy at `/privacy`.

**Acceptance criteria**

- **AC-2.1** `/privacy` opens signed out and signed in. It states every fact in [privacy.md "What the privacy page says"](../../docs/product/privacy.md#what-the-privacy-page-says): what Homi collects, who can see it, what Homi never does, who stores and processes it, logs and backups, your rights (including erasing), and contact.
- **AC-2.2** Before sign-in it's in Hebrew; a signed-in member sees it in their own language.
- **AC-2.3** The contact address comes from the `HOMI_CONTACT_EMAIL` setting, never from the repository. Without it, the page says no address is set.

### User Story 3 - Erasing an account on request (Priority: P2)

Until erasing exists in the app, someone emails the contact address and the product owner erases the account by hand within 30 days, following a written procedure.

**Acceptance criteria**

- **AC-3.1** A runbook says how to confirm the request comes from the account's owner and how to erase an account without a house. For a member of a house, it says what to do until that procedure exists.

### User Story 4 - Choosing the language before sign-in (Priority: P2)

Added 2026-12-09 (product owner): a visitor who doesn't read Hebrew can switch to English before signing in, to read the privacy page or use the sign-in screen.

**Acceptance criteria**

- **AC-4.1** The homepage, the privacy and terms pages (signed out) and the sign-in screen show a switch to the other language, written in that language ("English" / "עברית"). Choosing it reloads the same page in that language (sign-in keeps where it returns to) and the browser remembers it, so every screen without a member language uses it: those three, and the screens for people without a house.
- **AC-4.2** Once someone is a member, their saved language applies, as before (spec 001, AC-1.4), whatever was chosen before sign-in; members don't see the switch and change their language in their profile.

### User Story 5 - Terms of use (Priority: P1)

Added 2026-12-09 (product owner): Homi is a personal project, offered free to a few invited households. Anyone can read its terms of use, which say what kind of project it is and that it's used at the user's own risk, and signing in is agreeing to them. The wording is in [privacy.md "What the terms page says"](../../docs/product/privacy.md#what-the-terms-page-says).

**Acceptance criteria**

- **AC-5.1** `/terms` opens signed out and signed in, in Hebrew before sign-in, with the language switch (AC-4.1). It has every section in privacy.md, the contact address from `HOMI_CONTACT_EMAIL` (as AC-2.3) and a link to the privacy page.
- **AC-5.2** A signed-in member sees the terms in their own language, without the switch (AC-4.2).
- **AC-5.3** The homepage links to the terms next to **Privacy**. The sign-in screen says, under its buttons, that signing in is agreeing to the terms and the privacy policy, with a link to each.

### Edge Cases

- Without a choice, screens before sign-in stay in Hebrew, whatever the browser's language (spec 001, AC-1.3).
- New members start in Hebrew, as before; the visitor's choice isn't copied to their profile.
- A signed-out visitor opening any other members-only address still goes to `/sign-in?next=…` (spec 001, AC-1.1).
- The installed app opens at `/`. Signed out, it shows the homepage, with its **Sign in** button.

## Requirements *(mandatory)*

- **FR-001** The homepage and privacy page are public and aren't behind a release switch: Google checks them on production.
- **FR-002** Both pages use the shared UI and i18n, like every other screen.
- **FR-003** The privacy page changes whenever the facts in privacy.md change.

## Success Criteria *(mandatory)*

- **SC-001** Google's **Publish app** is available after the production address and `/privacy` are entered in Google Auth Platform (runbook 3.4).

## Out of Scope

- Erasing an account in the app, and erasing a house member's account by hand: the next privacy spec.
- Who may create a house: unchanged (spec 002's allowlist).
- A logo or feature tour on the homepage.

## Assumptions

- The owner creates a dedicated Homi contact address and sets it as `HOMI_CONTACT_EMAIL` in Vercel Production (and Preview if wanted) before publishing.
- Strangers who sign in with Google can't create a house and have no invite, so for now an erasure request most likely comes from someone without a house.
