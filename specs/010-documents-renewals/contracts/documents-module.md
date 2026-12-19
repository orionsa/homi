# Contract: the documents module, and what it needs from tasks, finance and notifications

`src/modules/documents/index.ts` is new. Every function takes the caller's transaction (`tx`). Functions used by the app find the house from the signed-in member (`requireMember`), as every module does. Functions used by the job take the house explicitly and run in the job's system transaction.

Refusals are `DocumentError` codes (`DOCUMENT_ERROR_CODES`), translated by the screens from messages `documents.errors.*`: `not-allowed` (a newcomer or removed member, as in every module), `not-found`, `invalid`, `id-document-file`, `file-too-big`, `file-type`, `bill-not-found`, `date-not-later`, `snooze-too-late`, `changed`.

## Commands

### `createDocument(tx, input): Promise<string>`

- **Input** (`documentInputSchema`):
  - `name`, `type`, `expiresOn` (YYYY-MM-DD);
  - optional `memberId` or `carLabel` (not both), `notes`, `leadDays` (1–180, default 30), `recurringExpenseId`.
- **What it does:**
  - saves the document;
  - checks the member is a member of the house (kids included) and the bill is live (`finance.getBillLinks`);
  - if it's already inside its window or expired, creates its renewal task and sends "Renewal coming up" at once, with the caller as actor (`ensureRenewal`, below; AC-1.9, AC-4.2).
- **Answers** the new id. The file is added separately (`attachFile`), because it's uploaded to storage first.
- **Refuses:** `invalid` (Zod, both owners, a bad date), `not-found` (member), `bill-not-found`.

### `updateDocument(tx, id, input): Promise<void>`

- **Input:** the same schema, plus `seenUpdatedAt` (the row as the form loaded it; `changed` if someone saved in between).
- **What it does:**
  - saves the change;
  - **to an ID type:** clears the file in the same update (AC-2.3);
  - **with an open renewal task:**
    - a new expiry date whose window hasn't started: `tasks.finishRenewalTask` (AC-5.4);
    - otherwise, when the name, type, expiry date or member changed: `tasks.syncRenewalTask` with the new kind, name, due date and for-whom (AC-4.6, R3); it locks the task and answers whether it was still open, and only then `renewal_for` becomes the new expiry date (the open task stands for it, so `ensureRenewal` makes no second one);
  - **then `ensureRenewal`:** a longer lead time or an earlier date may put it inside its window now (edge cases).

### `deleteDocument(tx, id)` / `restoreDocument(tx, id)`

- **Delete:** soft-deletes the document, cancels its open renewal task (`tasks.cancelRenewalTask`), and leaves its snoozes unsent (the job skips them) (AC-6.2).
- **Restore:** clears `deleted_at` and `renewal_for`, then `ensureRenewal` (AC-6.3).

### `attachFile(tx, id, file: { path, name, size })` / `removeFile(tx, id)`

- **Attach:** after the server action has uploaded the file (`src/lib/document-files/storage.ts`), points the document at it. The old path, if any, is no longer readable (R7).
- **Refuses:** `id-document-file` for an ID document; `invalid` for a path that isn't under this house and document.
- **Remove:** clears the three file columns.

### `recordRenewal(tx, id, newExpiresOn): Promise<void>`

- "Renewed until?" (AC-5.1, AC-5.3): sets the new expiry date. The next renewal task then comes when its window starts.
- **Refuses:** `date-not-later` for a date on or before the current one; `changed` while its renewal task is still on (the date is then changed on the document, AC-5.4).

### `recreateRenewal(tx, id): Promise<void>`

- "Create the renewal task again" (AC-5.6): clears `renewal_for`, then `ensureRenewal`. Refuses `changed` unless its renewal task was cancelled or deleted.

### `snoozeRenewal(tx, taskId, days: 1 | 7): Promise<{ remindAt: Date }>`

- **Called from a notification's** `snooze_day` / `snooze_week` button (research R6).
- **What it does:** replaces the caller's waiting snooze for this task with one at 09:00 house time, `days` from today.
- **Refuses:**
  - `changed`: the task was taken, done, cancelled or deleted; the action layer says who has it, as spec 008's buttons do;
  - `snooze-too-late`: the time would be on or after the expiry date.

### Job: `createDueRenewals(tx, now): Promise<{ created: number }>` and `sendDueSnoozes(tx, now): Promise<{ sent: number }>`

- **Both run** in every house where it's 09:00 or later, house time (R4), from the `documents-renewals` job.
- **`createDueRenewals`:** runs `ensureRenewal` for every document due (R2), with no actor.
- **`sendDueSnoozes`:** sends each due snooze that still applies, and marks every due one handled (AC-9.3, AC-9.4).

### Inside the module: `ensureRenewal(tx, house, documentId, actorId | null)`

Locks the document row. If it is live, inside its window, and `renewal_for` isn't its expiry date:
1. calls `tasks.createRenewalTask`;
2. sets `renewal_task_id` and `renewal_for`;
3. sends `renewal_coming_up` to every adult but the actor (R5).

Running it twice creates nothing the second time.

### `eraseMember(tx, memberId): Promise<{ filePaths: string[] }>`

For the one erasure path, service role only (research R10): removes for good the person's own documents and snoozes, with their audit entries, and answers every file path those documents ever had, for the caller to delete from the bucket.

## Queries

| Function | Answers | Covers |
| --- | --- | --- |
| `listDocuments(tx, filters)` | The house's live documents, each with its group (`renew_soon` / `later` / `expired`), renewal state (R2), owner (member with colour and "former member", or car), days to expiry, and current task's assignee. Filters: `memberId`, `carLabel`, `type`. | AC-3.1–3.4 |
| `getDocument(tx, id)` | One document: every field, its file (name, size, served path), its bill (`finance.getBillLinks`), its renewal state and task, and past renewals (`tasks.listRenewalHistory`: due date renewed, done by, done at). | AC-3.5, 1.7 |
| `listDeletedDocuments(tx)` | Deleted documents, for "Deleted documents". | AC-6.2 |
| `listCarLabels(tx)` | The house's distinct car labels, for suggestions. | AC-1.4 |
| `listUpcomingRenewals(tx)` | Today's section: "Renew soon" and "Expired" documents whose renewal isn't done, expired first, then soonest. | AC-7.1 |
| `listForBill(tx, billId)` | A bill's live documents (name, id), for the bill's page. | AC-1.7 |
| `getRenewalForTask(tx, taskId)` | For the task page: the document id, its expiry date, and whether it has a live bill (`isLinkedToBill`). Null for a task that isn't a renewal. | AC-5.1, 5.2 |

## What documents call in tasks

New in `src/modules/tasks/index.ts` (research R3). Each takes documents' transaction and an explicit house id: they are also used by the job, where there's no signed-in member. The two that write a due date also take the house's time zone (`timeZone`), for the reminder's time, since tasks can't read identity's houses table (built in T002).

| Function | What it does |
| --- | --- |
| `createRenewalTask(tx, { houseId, timeZone, documentId, kind, name, dueOn, forWhom: memberId \| null })` | Adds an Open to-do with no assignee, due `dueOn`, titled `name`, with `renewal_document_id` and `renewal_kind`, the house's default reminder (`refreshTaskReminders`), and for-whom. Answers its id. |
| `syncRenewalTask(tx, { houseId, timeZone, taskId, kind, name, dueOn, forWhom }): Promise<boolean>` | Locks the task. For an Open, Waiting or Accepted renewal task: sets kind, title, due date (moving its reminder, spec 008) and for-whom, and answers true. Does nothing for a done or cancelled one, and answers false. |
| `finishRenewalTask(tx, { houseId, taskId })` | Marks it Done by the signed-in adult, as `markDone` does, withdrawing its notifications. Does nothing for one already done or cancelled. |
| `cancelRenewalTask(tx, { houseId, taskId })` | Cancels it, as `cancelTask` does, by the signed-in adult. Does nothing for one already done or cancelled. |
| `getRenewalTasks(tx, houseId, taskIds)` | Each task's status, assignee (name, colour), done by and at, and whether it's deleted. |
| `listRenewalHistory(tx, houseId, documentId)` | The document's done renewal tasks: due date, done by, done at. |

Tasks also show the words before a renewal's title (`renewal_kind`) wherever a title shows, and keep `renewal_coming_up` in their withdraw lists (R5).

## What documents call in finance

- `listBills(tx)` (exists): the form's choice of bills.
- **New, `getBillLinks(tx, billIds)`:** for each id in the house, its name, amount per payment ("about" for a variable bill), and whether it's live. Read only; it doesn't change finance's tables.

## What documents call in notifications

- `enqueue(tx, …)` (exists), with the new type `renewal_coming_up` (data-model.md, Notifications).
- **The catalog gains:**
  - the type, its feature (`documents`) and buttons (`take`, `snooze_day`, `snooze_week`);
  - its text in `messages.ts` and in he and en: "Renew: <name> (<owner>), expires <date>" and "Car test: …" / "Warranty ends: …", by kind.
- **The action layer** (`src/app/(app)/(shell)/notifications/act-core.ts`):
  - `snooze_day` and `snooze_week` call `documents.snoozeRenewal` and answer "We'll remind you tomorrow" or "… on <date>";
  - `take` stays spec 008's;
  - `actionsThatApply` shows the snooze buttons while the task is Open and the time is before the expiry.
