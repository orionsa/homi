# Privacy and your account

Anyone with a Google account can sign in to Homi. This document covers the pages anyone can open without signing in (a homepage, a privacy page and the terms of use), what the privacy and terms pages say, and how someone erases their account. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain); erasing an account is the one exception to soft delete.

## Change log

- 2027-01-02: The assistant (spec 016): what goes to Telegram and to the AI service, what Homi keeps, and what erasing removes. "Homi doesn't share data" now says it shares only with the services listed, and only for what people use it for. **The page's wording waits for the product owner's approval.**
- 2026-12-26: Google Calendar sync: Homi can use only the calendar it makes, what it puts there, how to stop, and what erasing removes (spec 013, accepted with the spec; plan).
- 2026-12-22: Export to Google Sheets: an adult who connects Google Drive lets Homi use only the files it creates there; the house's money goes into a spreadsheet in their own Drive; how to stop; erasing removes Homi's access (spec 011, accepted with the spec; plan).
- 2026-12-19: Documents: what Homi keeps (never a scan of an ID document), and erasing removes a person's own documents (spec 010, accepted with the spec; plan).
- 2026-12-17: The privacy page names the push services (spec 008, T005).
- 2026-12-16: Phone notifications pass through your phone's or browser's push service, encrypted for your device (spec 008) (product owner).
- 2026-12-09: Terms of use page at `/terms`, linked from the homepage; signing in is agreeing to it (product owner).
- 2026-12-09: The homepage and privacy page are built (spec 004). Erasing an account by email has a written procedure ([account-erasure runbook](../runbooks/account-erasure.md)); for now it covers accounts without a house.
- 2026-12-03: Created: public homepage and privacy page, and erasing an account (product owner).

## Public pages

Google lets any Google account sign in only if the app has a public homepage and a public privacy policy. Otherwise sign-in is limited to a short list of testers, and the nightly backup's access to Google Drive expires every 7 days.

- **Homepage** (the app's main address): one short screen saying what Homi is, with a **Sign in** button and a **Privacy** link. No feature tour. Signed-in members keep going straight to the app.
- **Privacy page:** the policy described [below](#what-the-privacy-page-says), linked from the homepage.
- **Terms page** (`/terms`): the terms of use described [below](#what-the-terms-page-says), linked from the homepage. The sign-in screen says that signing in is agreeing to the terms and the privacy policy, with a link to each.
- **Language:** like every screen before sign-in, these pages are in Hebrew ([ui-ux.md](ui-ux.md#language-and-layout)). A signed-in member who opens the privacy page sees it in their own language.

## What the privacy page says

The product owner approves the final wording. The page must state these facts, and it changes whenever they change.

**What Homi collects**

- From Google, when you sign in: your name, email address and profile picture.
- What your household enters: tasks, events, shopping lists, money (expenses, income, budgets) and documents (names, expiry dates, notes and an optional file such as a policy PDF; for passports, ID cards and driving licences only the expiry date, never a scan).
- If you connect Telegram: your Telegram account's number and name, and which messages you sent the bot (when, and what each added). Not their text: its words are kept only while the bot waits for an answer, for under an hour.
- Cookies: only the ones that keep you signed in.

**Who can see it:** only the members of your house, as their role allows ([roles](houses-and-members.md#roles)).

**What Homi never does:** show ads, sell your data, or run analytics or tracking. It shares data only with the services below, and only to do what you use it for. Adding any of these needs this document and the privacy page updated first.

**Who stores and processes it**

- **Supabase:** the database and sign-in, stored in the EU (Frankfurt).
- **Vercel:** hosts the app.
- **Google:** sign-in, and Google Drive holds the encrypted nightly backups. If an adult exports the money to Google Sheets, Google also stores that spreadsheet in their own Drive: Homi can use only the files it created there, never their other files. Homi keeps its access encrypted, and forgets it when they disconnect, leave the house or erase their account; the spreadsheet is theirs and stays in their Drive. If an adult connects Google Calendar (phase 2, once released), Homi can use only the "Homi" calendar it makes there, never their other calendars. It puts in the titles, times and locations of their appointments and events, with a link to Homi. When they disconnect, leave the house or erase their account, Homi removes that calendar and forgets its access; if Google can't be reached, it tries for up to 24 hours.
- **GitHub Actions:** runs the nightly backup job.
- **Apple, Google, Mozilla or Microsoft push services:** carry phone and browser notifications to your device, depending on which phone or browser you use. Each notification is encrypted for your device only, so they can't read it. A notification shows a short text (a task's title, a name, an amount), which can appear on your lock screen; you choose which notifications you get, in your settings.
- **Telegram** ([assistant](assistant.md)), for an adult who connects it: carries the messages between them and the bot and keeps them in the chat. They aren't end-to-end encrypted, so Telegram can read them.
- **The AI service** (Google to begin with; the page shows the name in the settings), for a house where an admin turned the assistant on: gets each message an adult writes to the bot, with the date and time, the members' names, and the names of shopping lists, expense categories and stores. Nothing else: no emails, existing tasks, expenses, totals or documents. People there may read it and use it to improve its products.

The points about Telegram and the AI service show only where the assistant is set up.

**Logs:** the server's logs hold no personal data. Vercel keeps them for 1 hour, Supabase for 1 day.

**Backups:** one encrypted copy of the database each night; the newest 30 are kept. Only the product owner can decrypt them.

**Your rights:** the page covers Israel's Privacy Protection Law (including Amendment 13) and the basics of the EU's GDPR, since some users may live in the EU: why the data is used (to run Homi for your household), that it's stored in the EU, and how to ask to see, correct or erase your data. The product owner reviews this text; it isn't legal advice.

**Contact:** a dedicated Homi email address, shown on the page. It comes from the hosting settings and is never written in the repository.

## What the terms page says

The product owner approved the wording on 2026-12-09; the full text is in the app's message files (`terms`). It's written to protect the product owner as far as the law allows. It isn't legal advice, and a lawyer hasn't reviewed it. If the Hebrew and English differ, the Hebrew applies.

- **What kind of project Homi is:** a private, personal, non-commercial project, built by one person ("the operator") for their own household and offered free to a few invited households. No company, staff, support or promised availability. Experimental, public code written with AI tools. Anyone who uses it does so by their own choice, understanding this, at their own risk.
- **Who may use it:** 18 and over. A minor only as a member of a house their parent or guardian belongs to, who agrees for them and is responsible for them. By invitation only; the operator may end anyone's access, or remove a house, at any time, without a reason or notice.
- **As is:** no warranty of any kind; no promise that it works, is available, is secure, or keeps data. Amounts, reminders and notifications may be wrong; don't rely on it for anything important. Not professional advice.
- **The user's responsibilities:** their own content and the right to enter it; no illegal use, attacks, access to others' data, scraping or commercial use. Their content stays theirs, used only to run Homi. They indemnify the operator for claims arising from their use.
- **Limitation of liability:** none, for any kind of damage, as far as the law allows; where it can't be excluded, at most 100 shekels in total. Liability that by law can't be limited isn't.
- **Other services:** Google, Supabase, Vercel and GitHub; the operator isn't responsible for them.
- **Changes:** the operator may change or shut down Homi (its data may then be deleted) and change the terms at any time; a new version applies once published, with its date.
- **Law and disputes:** Israeli law only; the courts in Tel Aviv-Jaffa have exclusive jurisdiction; claims individually, not as class actions, as far as the law allows.
- **General:** entire agreement (with the privacy policy), severability, no waiver, no transfer by the user.
- **Contact:** the same address as the privacy page.

Agreeing is by signing in (the notice on the sign-in screen). Nothing is stored about who agreed or when, and members who signed in before the terms existed aren't asked again.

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
- **Their Google Sheets export:** Homi's access to their Drive and its record of their spreadsheets. The spreadsheets in their own Drive aren't Homi's and stay.
- **Their Google Calendar connection:** the "Homi" calendar in their Google account, Homi's access and its record of what it sent. If Google can't be reached, this takes up to 24 hours.
- **Their Telegram connection:** the account's number and name, and the record of their messages to the bot. What those messages added follows the rules below. The chat itself is in Telegram, where they can delete it.
- **Their own documents:** documents that were theirs (their passport, their driving licence) are removed with their files. Renewal tasks already done stay, anonymised like other tasks.
- **Records in a house others still use stay, anonymised.** Tasks they created or were assigned, events, shopping items, and expenses or income they paid stay, but show **"Deleted member"** instead of their name and photo. House totals and history stay correct.
- **"Who changed what" history:** the entries stay, showing "Deleted member", and their name, email and photo are removed from the saved before-and-after copies.
- **Backups:** their data leaves the nightly backups within 30 days, as old copies are replaced. If a backup is ever restored, every erased account is erased again. To do that, Homi keeps a list of erased account ids and nothing else about them.

### To settle in the spec

- What other members see during the 30 days, and whether the member's open tasks go back to the open pool at once or only when the account is erased.
- What happens to the member's recurring income (their monthly contribution) and recurring bills they pay.
- How the product owner confirms that an email request comes from the account's owner.
