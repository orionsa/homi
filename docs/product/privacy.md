# Privacy and your account

Anyone with a Google account can sign in to Homi. This document covers the two pages anyone can open without signing in (a homepage and a privacy page), what the privacy page promises, and how someone erases their account. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain); erasing an account is the one exception to soft delete.

## Change log

- 2026-12-09: The homepage and privacy page are built (spec 004). Erasing an account by email has a written procedure ([account-erasure runbook](../runbooks/account-erasure.md)); for now it covers accounts without a house.
- 2026-12-03: Created: public homepage and privacy page, and erasing an account (product owner).

## Public pages

Google lets any Google account sign in only if the app has a public homepage and a public privacy policy. Otherwise sign-in is limited to a short list of testers, and the nightly backup's access to Google Drive expires every 7 days.

- **Homepage** (the app's main address): one short screen saying what Homi is, with a **Sign in** button and a **Privacy** link. No feature tour. Signed-in members keep going straight to the app.
- **Privacy page:** the policy described [below](#what-the-privacy-page-says), linked from the homepage.
- **Language:** like every screen before sign-in, both pages are in Hebrew ([ui-ux.md](ui-ux.md#language-and-layout)). A signed-in member who opens the privacy page sees it in their own language.

## What the privacy page says

The product owner approves the final wording. The page must state these facts, and it changes whenever they change.

**What Homi collects**

- From Google, when you sign in: your name, email address and profile picture.
- What your household enters: tasks, events, shopping lists, money (expenses, income, budgets) and, later, documents.
- Cookies: only the ones that keep you signed in.

**Who can see it:** only the members of your house, as their role allows ([roles](houses-and-members.md#roles)).

**What Homi never does:** show ads, sell or share your data, or run analytics or tracking. Adding any of these needs this document and the privacy page updated first.

**Who stores and processes it**

- **Supabase:** the database and sign-in, stored in the EU (Frankfurt).
- **Vercel:** hosts the app.
- **Google:** sign-in, and Google Drive holds the encrypted nightly backups.
- **GitHub Actions:** runs the nightly backup job.

**Logs:** the server's logs hold no personal data. Vercel keeps them for 1 hour, Supabase for 1 day.

**Backups:** one encrypted copy of the database each night; the newest 30 are kept. Only the product owner can decrypt them.

**Your rights:** the page covers Israel's Privacy Protection Law (including Amendment 13) and the basics of the EU's GDPR, since some users may live in the EU: why the data is used (to run Homi for your household), that it's stored in the EU, and how to ask to see, correct or erase your data. The product owner reviews this text; it isn't legal advice.

**Contact:** a dedicated Homi email address, shown on the page. It comes from the hosting settings and is never written in the repository.

## Erasing your account

Erasing an account is permanent: it can't be restored. It's the one exception to soft delete.

### Until erasing in the app exists

Someone asks by email to the contact address. The product owner erases the account by hand, following a written procedure, **within 30 days** of the request. The same rules as in the app apply ([what erasing removes](#what-erasing-removes)).

### In the app

- **Where:** personal settings, **Delete my account**, with a strong confirmation.
- **30 days to change your mind.** The account is locked and hidden from the house at once, and its owner is signed out. Signing in again within 30 days offers to cancel, which brings everything back as it was. After 30 days the account is erased for good.
- **Only admin:** someone who is the only admin of a house with other members must make another member admin first. The app doesn't start deleting until they do.
- **Only member:** if they're the only member, the whole house is erased with the account, including kid profiles and everything in it.
- **Coming back:** signing in later with the same Google account starts a new, empty account. Nothing from before comes back.

### What erasing removes

- **The account and profile:** sign-in, name, email, photo, colour and settings.
- **Records in a house others still use stay, anonymised.** Tasks they created or were assigned, events, shopping items, and expenses or income they paid stay, but show **"Deleted member"** instead of their name and photo. House totals and history stay correct.
- **"Who changed what" history:** the entries stay, showing "Deleted member", and their name, email and photo are removed from the saved before-and-after copies.
- **Backups:** their data leaves the nightly backups within 30 days, as old copies are replaced. If a backup is ever restored, every erased account is erased again. To do that, Homi keeps a list of erased account ids and nothing else about them.

### To settle in the spec

- What other members see during the 30 days, and whether the member's open tasks go back to the open pool at once or only when the account is erased.
- What happens to the member's recurring income (their monthly contribution) and recurring bills they pay.
- How the product owner confirms that an email request comes from the account's owner.
