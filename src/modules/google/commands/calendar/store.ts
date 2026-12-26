import { randomBytes } from "node:crypto";

import { sql } from "kysely";

import type { SignedInUser, Transaction } from "@/lib/db/transaction";
import type { Day } from "@/lib/months";
import { listLoginsForJobs } from "@/modules/identity";
import type { PersonalCalendarThing } from "@/modules/tasks";

import { CALENDAR_UNSURE } from "../../rules/calendar-failure";
import type { SentEntry } from "../../rules/calendar-diff";

/**
 * What the calendar sync reads and saves in the google schema (spec 013,
 * T007; research R3–R5): the connections, a sync's claim on one, and what was
 * sent. Everything but `readOwnCalendar` runs in a system transaction.
 */

/** An active connection, and the login of the adult whose it is. */
export type ActiveCalendar = { id: string; houseId: string; memberId: string; user: SignedInUser };

/**
 * The active connections, of one house or of all, the longest-waiting first:
 * every sync touches its row, so the untouched ones come first and everybody
 * gets a turn. Whoever left, and deleted houses, are left out.
 */
export async function findCalendars(
  tx: Transaction,
  houses?: readonly string[],
): Promise<ActiveCalendar[]> {
  const rows = await tx
    .selectFrom("google.calendar_connections")
    .select(["id", "house_id", "member_id"])
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .$if(houses !== undefined, (query) => query.where("house_id", "in", houses!))
    .orderBy("updated_at")
    .orderBy("id")
    .execute();
  const members = rows.map((row) => row.member_id);
  const logins = new Map(
    (await listLoginsForJobs(tx, members)).map((login) => [login.memberId, login.userId]),
  );
  return rows.flatMap((row) => {
    const userId = logins.get(row.member_id);
    return userId
      ? [{ id: row.id, houseId: row.house_id, memberId: row.member_id, user: { id: userId } }]
      : [];
  });
}

/** The caller's own connection and what was sent to it, or null once it ended. As the adult. */
export async function readOwnCalendar(tx: Transaction, connectionId: string) {
  const connection = await tx
    .selectFrom("google.calendar_connections")
    .select(["synced_fingerprint", sql<Day>`syncs_from::text`.as("syncs_from")])
    .where("id", "=", connectionId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!connection) return null;
  return { syncsFrom: connection.syncs_from, syncedFingerprint: connection.synced_fingerprint };
}

const liveEntries = (tx: Transaction, connectionId: string) =>
  tx
    .selectFrom("google.calendar_entries")
    .where("connection_id", "=", connectionId)
    .where("deleted_at", "is", null);

/** Everything that was sent, or was being sent. As the adult. */
export async function readSentEntries(tx: Transaction, connectionId: string): Promise<SentEntry[]> {
  const rows = await liveEntries(tx, connectionId)
    .select(["id", "source_type", "source_id", "google_event_id", "sent_hash"])
    .execute();
  return rows.map((row) => ({
    rowId: row.id,
    source: row.source_type as PersonalCalendarThing["source"],
    sourceId: row.source_id,
    entryId: row.google_event_id,
    sentHash: row.sent_hash,
  }));
}

/**
 * The things whose entry is on a day before the sync began: they were moved
 * there, and keep their entry (spec, edge cases). Almost always none, so asking
 * whether anything changed stays small. As the adult.
 */
export async function readKeptFromBefore(
  tx: Transaction,
  connectionId: string,
  syncsFrom: Day,
): Promise<string[]> {
  const rows = await liveEntries(tx, connectionId)
    .select("source_id")
    .where("last_day", "<", sql<Date>`${syncsFrom}::date`)
    .execute();
  return rows.map((row) => row.source_id);
}

/** How long the sync waits before making another calendar after an unsure answer. */
const UNSURE_WAIT_MS = 60 * 60_000;

/**
 * Takes the connection for 5 minutes, or answers null when another sync has it
 * or it ended (research R4). Forgets the last complete sync's fingerprint until
 * this one is complete, so one that's cut off or fails is always tried again.
 */
export async function claimCalendar(
  tx: Transaction,
  connectionId: string,
  now: Date,
): Promise<{ calendarId: string | null; secret: Buffer } | null> {
  const claimed = await tx
    .updateTable("google.calendar_connections")
    .set({ claimed_until: sql<Date>`now() + interval '5 minutes'`, synced_fingerprint: null })
    .where("id", "=", connectionId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .where((or) =>
      or.or([or("claimed_until", "is", null), or("claimed_until", "<=", sql<Date>`now()`)]),
    )
    // Google may have made a calendar already: the next try waits (research R5).
    .where((or) =>
      or.or([
        or("calendar_id", "is not", null),
        or("last_error", "is distinct from", CALENDAR_UNSURE),
        or("updated_at", "<=", new Date(now.getTime() - UNSURE_WAIT_MS)),
      ]),
    )
    .returning("calendar_id")
    .executeTakeFirst();
  if (!claimed) return null;
  const token = await tx
    .selectFrom("google.calendar_tokens")
    .select("secret")
    .where("connection_id", "=", connectionId)
    .executeTakeFirstOrThrow();
  // An active connection always has one (data-model.md).
  if (!token.secret) throw new Error("An active calendar connection has no token");
  return { calendarId: claimed.calendar_id, secret: token.secret };
}

/** Whether the connection is still active and claimed: asked right before each write to Google. */
export async function isStillClaimed(tx: Transaction, connectionId: string): Promise<boolean> {
  const row = await tx
    .selectFrom("google.calendar_connections")
    .select("id")
    .where("id", "=", connectionId)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .where("claimed_until", ">", sql<Date>`now()`)
    .executeTakeFirst();
  return row !== undefined;
}

/** Google may have made a calendar Homi knows nothing of. Kept also when the connection ended meanwhile. */
export async function recordCalendarUnsure(tx: Transaction, connectionId: string): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({ last_error: CALENDAR_UNSURE })
    .where("id", "=", connectionId)
    .execute();
}

/**
 * The calendar Homi just made. Saved also when the connection ended meanwhile:
 * that's how its removal finds it (research R9).
 */
export async function saveCalendarId(
  tx: Transaction,
  connectionId: string,
  calendarId: string,
): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({ calendar_id: calendarId })
    .where("id", "=", connectionId)
    .execute();
}

/** A random id Homi chooses for an entry (research R5). */
const newEntryId = () => randomBytes(16).toString("hex");

/** Saves the entry's id, before Google is told about it. */
export async function startEntry(
  tx: Transaction,
  { id, houseId, memberId }: ActiveCalendar,
  thing: PersonalCalendarThing,
  lastDay: Day,
): Promise<SentEntry> {
  const entryId = newEntryId();
  const row = await tx
    .insertInto("google.calendar_entries")
    .values({
      house_id: houseId,
      member_id: memberId,
      connection_id: id,
      source_type: thing.source,
      source_id: thing.id,
      google_event_id: entryId,
      last_day: lastDay,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { rowId: row.id, source: thing.source, sourceId: thing.id, entryId, sentHash: null };
}

/** The entry is gone from Google for good: it starts over under a new id. */
export async function restartEntry(tx: Transaction, entry: SentEntry): Promise<SentEntry> {
  const entryId = newEntryId();
  await tx
    .updateTable("google.calendar_entries")
    .set({ google_event_id: entryId, sent_hash: null })
    .where("id", "=", entry.rowId)
    .execute();
  return { ...entry, entryId, sentHash: null };
}

/** Google confirmed the entry. */
export async function confirmEntry(
  tx: Transaction,
  entry: SentEntry,
  hash: string,
  lastDay: Day,
): Promise<void> {
  await tx
    .updateTable("google.calendar_entries")
    .set({ sent_hash: hash, last_day: lastDay })
    .where("id", "=", entry.rowId)
    .execute();
}

/** Google confirmed that the entry is gone. */
export async function forgetEntry(tx: Transaction, entry: SentEntry): Promise<void> {
  await tx
    .updateTable("google.calendar_entries")
    .set({ deleted_at: sql<Date>`now()` })
    .where("id", "=", entry.rowId)
    .execute();
}

/** Ends the claim, after a complete sync, a failure, or one that stopped early. */
export async function releaseCalendar(tx: Transaction, connectionId: string): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({ claimed_until: null })
    .where("id", "=", connectionId)
    .execute();
}

/** A complete sync: what it matched, and that nothing is failing any more. */
export async function recordSynced(
  tx: Transaction,
  connectionId: string,
  { fingerprint, at }: { fingerprint: string; at: Date },
): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({
      last_synced_at: at,
      synced_fingerprint: fingerprint,
      failing_since: null,
      told_at: null,
      last_error: null,
    })
    .where("id", "=", connectionId)
    .where("ended_at", "is", null)
    .execute();
}

/** The lock that connecting, disconnecting and leaving take first (migration 0045). */
export async function lockCalendar(tx: Transaction, memberId: string): Promise<void> {
  await sql`select google.lock_calendar(${memberId}::uuid)`.execute(tx);
}

/** An active connection's failures in a row, and its access as stored; null once it ended. */
export async function readFailing(tx: Transaction, connectionId: string) {
  const row = await tx
    .selectFrom("google.calendar_connections as c")
    .innerJoin("google.calendar_tokens as t", "t.connection_id", "c.id")
    .select(["c.failing_since", "c.told_at", "t.secret"])
    .where("c.id", "=", connectionId)
    .where("c.ended_at", "is", null)
    .where("c.deleted_at", "is", null)
    .executeTakeFirst();
  return row ? { failingSince: row.failing_since, toldAt: row.told_at, secret: row.secret } : null;
}

/** The first failure in a row, whether the adult was told, and why the last one failed. */
export async function recordFailing(
  tx: Transaction,
  connectionId: string,
  { code, failingSince, toldAt }: { code: string; failingSince: Date; toldAt: Date | null },
): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({ failing_since: failingSince, told_at: toldAt, last_error: code })
    .where("id", "=", connectionId)
    .execute();
}

/** Ends the connection and forgets its access. There's no calendar Homi could remove. */
export async function endCalendar(
  tx: Transaction,
  connectionId: string,
  reason: "access_lost" | "calendar_gone",
): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({ ended_at: sql<Date>`now()`, ended_reason: reason })
    .where("id", "=", connectionId)
    .execute();
  await tx
    .updateTable("google.calendar_tokens")
    .set({ secret: null, cleared_at: sql<Date>`now()` })
    .where("connection_id", "=", connectionId)
    .execute();
}

/** An ended connection whose calendar is still to be removed, until when. */
export type PendingRemoval = { id: string; memberId: string; until: Date };

/** The removals that are waiting, the longest-untouched first, so each gets its turn. */
export async function findRemovals(
  tx: Transaction,
  { connections, houses }: { connections?: readonly string[]; houses?: readonly string[] },
): Promise<PendingRemoval[]> {
  const rows = await tx
    .selectFrom("google.calendar_connections")
    .select(["id", "member_id", "removal_until"])
    .where("removal", "=", "pending")
    .$if(connections !== undefined, (query) => query.where("id", "in", connections!))
    .$if(houses !== undefined, (query) => query.where("house_id", "in", houses!))
    .orderBy("updated_at")
    .orderBy("id")
    .execute();
  // `pending` always has its time (migration 0045).
  return rows.map((row) => ({ id: row.id, memberId: row.member_id, until: row.removal_until! }));
}

/** Takes a waiting removal for 5 minutes, or answers null when a sync or another removal has it. */
export async function claimRemoval(
  tx: Transaction,
  connectionId: string,
): Promise<{ calendarId: string | null; secret: Buffer } | null> {
  const claimed = await tx
    .updateTable("google.calendar_connections")
    .set({ claimed_until: sql<Date>`now() + interval '5 minutes'` })
    .where("id", "=", connectionId)
    .where("removal", "=", "pending")
    .where((or) =>
      or.or([or("claimed_until", "is", null), or("claimed_until", "<=", sql<Date>`now()`)]),
    )
    .returning("calendar_id")
    .executeTakeFirst();
  if (!claimed) return null;
  const token = await tx
    .selectFrom("google.calendar_tokens")
    .select("secret")
    .where("connection_id", "=", connectionId)
    .executeTakeFirstOrThrow();
  // Kept until the removal is over (data-model.md).
  if (!token.secret) throw new Error("A calendar's removal has no token");
  return { calendarId: claimed.calendar_id, secret: token.secret };
}

/** The removal is over, one way or the other: Homi forgets the access. */
export async function finishRemoval(
  tx: Transaction,
  connectionId: string,
  removal: "done" | "gave_up",
): Promise<void> {
  const finished = await tx
    .updateTable("google.calendar_connections")
    .set({ removal, removal_until: null, claimed_until: null })
    .where("id", "=", connectionId)
    .where("removal", "=", "pending")
    .returning("id")
    .executeTakeFirst();
  if (!finished) return;
  await tx
    .updateTable("google.calendar_tokens")
    .set({ secret: null, cleared_at: sql<Date>`now()` })
    .where("connection_id", "=", connectionId)
    .execute();
  // The person erased their account meanwhile: the rest of it goes for good (migration 0048).
  await sql`select google.erase_removed_calendar(${connectionId}::uuid)`.execute(tx);
}

/** It didn't work this time; it stays waiting for the next run. */
export async function recordRemovalFailed(
  tx: Transaction,
  connectionId: string,
  code: string,
): Promise<void> {
  await tx
    .updateTable("google.calendar_connections")
    .set({ last_error: code, claimed_until: null })
    .where("id", "=", connectionId)
    .where("removal", "=", "pending")
    .execute();
}
