# Contract: the `notifications` module, and what other modules add

What `src/modules/notifications/index.ts` offers. Everything else in the module is private (constitution II). Functions called by a person take the request's transaction first and find the caller's member themselves (`requireMember`). Functions called by other modules and jobs take the transaction and explicit ids. Inputs are validated with Zod. A refusal is a `NotificationError` with a code.

## Called by other modules (inside their transaction)

| Function | Does | Covers |
| --- | --- | --- |
| `enqueue(tx, { houseId, recipients, actorMemberId?, type, subject?, params, link, actions?, dedupeKey? })` | One row per recipient, leaving out the actor, anyone not an active adult of the house, and existing `dedupeKey`s. Sets `deliver_after` from the person's preferences and quiet hours. Writes nothing in production while `notifications` is off. | AC-2.1, 3.1–3.7, 3.11, 5.2, 5.4, 7.4 |
| `withdraw(tx, { subject, types })` | Marks unsent rows of those types withdrawn. | AC-5.6 |
| `releaseMember(tx, memberId)` | Withdraws their unsent rows and turns off their devices. Called by the remove and leave actions. | AC-6.1 |
| `eraseMember(tx, memberId)` | Removes their devices, list, deliveries, preferences and quiet hours for good, and clears the start of their comments in others' rows. For the account-erasure path. | AC-6.2 |

## Called by the app for the signed-in person

| Function | Does | Covers |
| --- | --- | --- |
| `registerDevice(tx, { endpoint, keys, userAgent })` | Saves or restores this device (push host check), returns its id for the `homi_device` cookie, and enqueues the `test` notification. | AC-1.3 |
| `removeDevice(tx, deviceId)` | Turns off one of the caller's devices. | AC-1.6, 6.3 |
| `sendTest(tx, deviceId)` | A `test` notification to that device. | AC-1.6 |
| `getMySettings(tx)` | Device count, whether a given device is on, types off, quiet periods. | AC-1.6, 5.1, 5.3 |
| `setTypeEnabled(tx, type, enabled)`, `addQuietPeriod(tx, input)`, `removeQuietPeriod(tx, id)` | Personal settings. | AC-5.1, 5.3 |
| `listMine(tx, { before? })` | The last 90 days, newest first, 30 at a time, each with its text written in the caller's language (R6). | AC-2.3, 2.8, 3.10 |
| `countUnread(tx)` | Up to 10. | AC-2.2 |
| `markRead(tx, id)`, `markAllRead(tx)` | Own rows only. | AC-2.4–2.6 |
| `getForAction(tx, id)` | The caller's notification with its type, subject and actions, for the action route. | AC-3.8 |

## Called by the sender job

| Function | Does | Covers |
| --- | --- | --- |
| `sendDue(db, { memberId?, houseId?, push })` | Claims due rows (all, or one member's or one house's right after an action), sends them through `push` (`web-push` in the app, a fake in tests), records deliveries, retries, drops gone devices, and bundles more than 3 into a summary. Manages its own transactions (R4). | SC-001, AC-1.7, 5.5, FR-016 |

## Pure rules (exported for tests and screens)

| Function | Does |
| --- | --- |
| `quietUntil(periods, now, timeZone)` | When the current quiet stretch ends, `null` if not quiet, or `"never"` (R8). |
| `deviceLabel(userAgent)` | "iPhone", "Android", "Chrome on Windows"… |
| `NOTIFICATION_TYPES`, `typeFeature(type)` | The catalog, and which feature switch each type needs. |

## Added to other modules

| Module | Function | Does | Covers |
| --- | --- | --- | --- |
| tasks | the assignment helpers, `answerTask`, `takeTask`, `markDone`, `cancelTask`, `deleteTask`, `addComment` | Call `enqueue` / `withdraw` as research R5 and R9 say. | AC-3.1–3.4, 5.6 |
| tasks | `remindAt(...)` (pure), the `reminder` field in `createTask`, `updateTask`, `createEvent`, `updateEvent` | Work out `remind_at`. | AC-4.1, 4.3, 4.4, 4.7, 4.8 |
| tasks | `getHouseDefaults(tx)`, `setHouseDefaults(tx, input)` | House settings. | AC-4.5 |
| tasks | `sendDueReminders(tx, now?)` | The `tasks-reminders` job. | AC-4.2, 4.3, 4.6, 4.7 |
| tasks | `alertUnassignedSoon(tx, now?)` | The `tasks-unassigned-soon` job. | AC-3.3 |
| tasks | `getTaskState(tx, id)` | Status, assignee, deleted: for the list's buttons and the action route. | AC-2.7, 3.8 |
| tasks | `listToday(tx)`, `listOpenDueSoon(tx)`, `listEventsComingUp(tx, days)` | Today's sections. | AC-8.2–8.4 |
| shopping | `setGoing`, `finishTrip` | `enqueue` going shopping to the other adults; `withdraw` when not going or finished. | AC-3.5, 5.6 |
| shopping | `getTripState(tx, id)`, `listCurrentListCounts(tx)` | The list's buttons; Today. | AC-2.7, 8.5 |
| finance | `confirmBillPeriod` | Also `withdraw`s the bill's waiting notification. | AC-5.6 |
| finance | `listBillPeriodsStartingToWait(tx, houseId, today)`, `getBillPeriodState(tx, id)` | The `finance-bills-waiting` job; the list's buttons. | AC-3.6, 2.7 |
| identity | `listAdults(tx, houseId)`, `getNotificationProfiles(tx, memberIds)` | Active adults of a house; each person's language and house time zone, for `enqueue` and the sender. | AC-3.10, 3.11 |
