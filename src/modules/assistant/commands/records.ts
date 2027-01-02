import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import type { CurrentMember } from "@/modules/identity";

import { titleOf } from "../rules/reply";
import { NOTE_CODES, waitingSchema, type Note, type NoteCode, type WaitingThing } from "../schemas";

/**
 * The records of handled messages and open questions (spec 016, research R6,
 * R9). Every function runs as the person who wrote, in their own transaction.
 */

/** A message that's still "working" after this long was cut off. */
const CUT_OFF = sql`now() - interval '60 seconds'`;

export type Claim =
  /** Ours to read, for the first time or again after a crash. */
  | { state: "read"; id: string }
  /** Everything is saved; the answer may not have arrived. */
  | { state: "answer"; id: string }
  /** Another call is reading it now. */
  | { state: "busy" }
  | { state: "done" };

/** Takes a message, so that it's handled once (AC-2.9). */
export async function claimMessage(
  tx: Transaction,
  { member, house }: CurrentMember,
  { chatId, messageId }: { chatId: number; messageId: number },
): Promise<Claim> {
  const added = await tx
    .insertInto("assistant.messages")
    .values({
      house_id: house.id,
      member_id: member.id,
      chat_id: String(chatId),
      message_id: String(messageId),
    })
    .onConflict((conflict) => conflict.columns(["chat_id", "message_id"]).doNothing())
    .returning("id")
    .executeTakeFirst();
  if (added) return { state: "read", id: added.id };

  const row = await tx
    .selectFrom("assistant.messages")
    .select(["id", "state", "attempts"])
    .select(sql<boolean>`claimed_at > ${CUT_OFF}`.as("is_recent"))
    .where("chat_id", "=", String(chatId))
    .where("message_id", "=", String(messageId))
    .forUpdate()
    .executeTakeFirst();
  // Not theirs to see: this Telegram account was another member's then.
  if (!row || row.state === "answered") return { state: "done" };
  if (row.state === "saved") return { state: "answer", id: row.id };
  if (row.is_recent) return { state: "busy" };
  if (row.attempts >= 2) {
    await settleMessage(tx, row.id, "failed", [{ code: "failed" }]);
    return { state: "answer", id: row.id };
  }
  await tx
    .updateTable("assistant.messages")
    .set({ attempts: 2, claimed_at: sql<Date>`now()` })
    .where("id", "=", row.id)
    .execute();
  return { state: "read", id: row.id };
}

export type Outcome = "added" | "asked" | "nothing" | "failed" | "limit";

/** The message is settled: whatever it added is saved in this same transaction. */
export async function settleMessage(
  tx: Transaction,
  id: string,
  outcome: Outcome,
  notes: Note[],
): Promise<void> {
  await tx
    .updateTable("assistant.messages")
    .set({ state: "saved", outcome, notes: notes.map(({ code }) => code) })
    .where("id", "=", id)
    .execute();
}

/** The notes' codes as they were saved; their words weren't. */
export const savedNotes = (codes: string[]): Note[] =>
  NOTE_CODES.filter((code: NoteCode) => codes.includes(code)).map((code) => ({ code }));

// ---- Open questions ------------------------------------------------------------------------------------

export type OpenQuestion = {
  id: string;
  waiting: WaitingThing[];
  questionMessageId: number | null;
};

/** The person's open question, locked, or null. One that's too old is closed here. */
export async function lockOpenQuestion(
  tx: Transaction,
  memberId: string,
): Promise<OpenQuestion | null> {
  const row = await tx
    .selectFrom("assistant.open_questions")
    .select(["id", "waiting", "question_message_id"])
    .select(sql<boolean>`expires_at <= now()`.as("is_late"))
    .where("member_id", "=", memberId)
    .where("closed_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!row) return null;
  const waiting = waitingSchema.safeParse(row.waiting);
  // Kept by an older version of Homi in a shape this one doesn't know: as good as late.
  if (row.is_late || !waiting.success) {
    await closeQuestion(tx, row.id);
    return null;
  }
  return {
    id: row.id,
    waiting: waiting.data,
    questionMessageId: row.question_message_id === null ? null : Number(row.question_message_id),
  };
}

/** Empties it: what it kept of the message's words is gone (AC-5.7). */
export async function closeQuestion(tx: Transaction, id: string): Promise<void> {
  await tx
    .updateTable("assistant.open_questions")
    .set({ waiting: null, closed_at: sql<Date>`now()` })
    .where("id", "=", id)
    .where("closed_at", "is", null)
    .execute();
}

/** Asks about the first thing waiting; the rest are asked about one at a time (AC-3.3). */
export async function openQuestion(
  tx: Transaction,
  { member, house }: CurrentMember,
  messageId: string,
  waiting: WaitingThing[],
): Promise<void> {
  await tx
    .insertInto("assistant.open_questions")
    .values({
      house_id: house.id,
      member_id: member.id,
      message_id: messageId,
      asks_for: waiting[0]!.missing[0]!.asksFor,
      // As text first: the database driver would otherwise encode it a second time.
      waiting: sql`(${JSON.stringify(waitingSchema.parse(waiting))}::text)::jsonb`,
    })
    .execute();
}

/** What's said about things that were waiting and won't be added (AC-3.4). */
export function droppedNote(waiting: WaitingThing[]): Note {
  const titles = waiting.flatMap(({ draft }) => titleOf(draft) ?? []);
  return {
    code: "dropped",
    ...(titles.length === waiting.length && { what: titles.join(", ").slice(0, 300) }),
  };
}

/**
 * What the last question asked for, if it ended without an answer in the last
 * day and the person wrote nothing since: then this message may be the answer
 * that came too late (AC-3.5).
 */
export async function lateQuestion(
  tx: Transaction,
  memberId: string,
  messageId: string,
): Promise<{ asksFor: string } | null> {
  const row = await tx
    .selectFrom("assistant.open_questions as question")
    .select(["question.asks_for", "question.expires_at", "question.closed_at"])
    .select(
      sql<boolean>`question.closed_at >= question.expires_at
        and question.expires_at > now() - interval '24 hours'
        and not exists (
          select 1 from assistant.messages later
          where later.member_id = question.member_id and later.id <> ${messageId}::uuid
            and later.created_at > question.created_at)`.as("is_late"),
    )
    .where("question.member_id", "=", memberId)
    .orderBy("question.created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return row?.is_late ? { asksFor: row.asks_for } : null;
}
