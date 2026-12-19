# Contract: routes

Addresses added or changed by spec 010. Earlier specs' route contracts still hold for everything else.

- **Gated:** documents need both `documents` and `tasks` released (research R11). While either is off in production, every address below answers "page not found", navigation has no Documents, Today has no Renewals, bills show no documents, and "Renewals" isn't in personal settings.
- **Member:** signed in with an active membership. Every member with a login is an adult (kids have no login), so this is the adults rule (AC-8.1).

| Route | Who | Gated | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/documents?member=&car=&type=` | Member | `documents` + `tasks` | **New.** The list in three groups, "Renew soon", "Later", "Expired" (`DocumentRow`: name, type, owner with colour, expiry date and how far, renewal state in words), filters as chips (member, car, type) that combine and clear, and "Add". Empty: one line about what Documents is for, and "Add". "Deleted documents" at the bottom. From 1024 px the list and the open document sit side by side (`Columns`, spec 006). | AC-3.1–3.4, 3.6 |
| `/documents/new` | Member | same | **New.** The form: type, name, whose (member chips, kids included, or "a car" with a text field and suggestions, or the house), expiry date, lead days ("Start the renewal 30 days before"), notes, a linked bill (`finance.listBills`), and the file (PDF or photo; none for ID types, with the line explaining why, and the notes hint for ID types). Save goes to the document. | AC-1.1–1.9, 2.1, 2.4 |
| `/documents/[id]` | Member | same | **New.** Every field; the file (`FileRow`: "Open" → `/document-files/<path>` in a new tab, its name and size; "Replace", "Remove"); the bill, opening `/money/bills/<id>` (only with `finance`); the renewal: its state in words, the current task with assignee or "open pool" opening `/tasks/<id>`, "Renewed? Enter the new expiry date" or "Create the renewal task again" when they apply; past renewals; Edit and Delete (undo toast). | AC-1.7, 3.5, 5.3, 5.6, 6.2 |
| `/documents/[id]/edit` | Member | same | **New.** The same form, filled. Changing the type to an ID type with a file asks first: "The file will be removed" (AC-2.3). Errors keep what was typed (`sendKeepingValues`). | AC-2.3, 4.6, 5.4, 6.1 |
| `/documents/deleted` | Member | same | **New.** Deleted documents with "Restore". | AC-6.2, 6.3 |
| `/document-files/[...path]` | Member | same | **New.** The file, read with the person's session (`documents.may_read_file`): only a live document's current file of their own house; anything else "not found". Headers: `Content-Type` from the extension, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=31536000, immutable`; for a PDF also `Content-Security-Policy: sandbox` and `Content-Disposition: inline; filename*=UTF-8''<name>`. | AC-1.5, 8.1, 8.2 |
| `/tasks/[id]` | Member | `tasks` | A renewal task shows its kind's words before the title and a "Document" link. Marking it done asks **"Renewed until?"** (date, Save, Skip), then "Did this cost anything?" unless its document has a live bill. | AC-4.5, 5.1, 5.2 |
| `/tasks`, `/tasks/calendar`, `/` (Today's task sections) | Member | `tasks` | Renewal tasks show their kind's words before the title (`renewal_kind`), in each person's language. | AC-4.5, 7.4 |
| `/` (Today) | Member | section: `documents` + `tasks` | A new **Renewals** section right after "Coming up" (second column from 1024 px): expired first, then soonest; each row: name and owner, how far ("in 12 days", "expired 3 days ago"), who has it or "open pool"; opening the document. Hidden when empty. | AC-7.1–7.3 |
| `/money/bills/[id]` | Member | `finance`; documents part `documents` + `tasks` | A bill shows its linked documents, each opening its page. | AC-1.7 |
| `/profile/notifications` | Member | type: `documents` | "Renewals" joins the list of types while `documents` is released. | AC-9.6 |
| `/notifications` | Member | `notifications` | "Renewal coming up" appears with "I'll take it", "Remind me tomorrow", "Remind me in a week" (those that still apply). Tapping opens `/tasks/<id>`. | AC-9.1–9.3, 9.7 |
| `/api/notifications/[id]/action` | Member | `notifications` | Accepts `snooze_day` and `snooze_week` (research R6) besides spec 008's buttons. | AC-9.3, 9.5 |
| `/api/jobs/documents-renewals` | Job secret | runs nothing in production unless `documents`, `tasks` and `notifications` are on | **New.** Hourly at minute 35: due renewal tasks, then due snoozes (research R4). | AC-4.1, 4.3, 9.3, 9.4 |

**Rules for the new routes**

- **Server actions** (`src/app/(app)/(shell)/documents/actions.ts`): validate with documents' Zod schemas, run in one user transaction, revalidate `/documents`, the document, `/tasks` and `/`. Errors come back as `DocumentError` keys.
- **Uploading a file:** the action checks the file (`documentFileSchema`: PDF starting with `%PDF-`, or WebP/JPEG; at most 3 MB), uploads it with the person's session to a new path, then calls `attachFile`. If saving fails after the upload, the file stays unreadable (it's no document's current file), as photos do. Photos are made smaller on the phone first (`resize.ts`, 1600 px).
- **Not found:** an id that isn't the caller's house, or is deleted (except on `/documents/deleted`), answers `not-found`, as every other id does.
- **Dates:** every date through `formatDate`, "in N days" by the house's calendar.
