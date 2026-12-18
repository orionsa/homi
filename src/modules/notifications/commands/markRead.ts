import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { NotificationError } from "../errors";
import { idSchema } from "../schemas";

/**
 * Marks one of the caller's notifications read (spec 008, AC-2.4, AC-2.6):
 * tapped in the list, or opened from a phone notification. Already read is
 * fine. Refused ("not-found") for anyone else's.
 */
export async function markRead(tx: Transaction, notificationId: unknown): Promise<void> {
  const id = idSchema.parse(notificationId);
  const current = await requireMember(tx);
  const row = await tx
    .updateTable("notifications.queue")
    .set({ read_at: sql`coalesce(read_at, now())` })
    .where("id", "=", id)
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .returning("id")
    .executeTakeFirst();
  if (!row) throw new NotificationError("not-found");
}

/** "Mark all as read" (AC-2.5): every unread notification of the caller's. Answers how many. */
export async function markAllRead(tx: Transaction): Promise<number> {
  const current = await requireMember(tx);
  const result = await tx
    .updateTable("notifications.queue")
    .set({ read_at: sql`now()` })
    .where("member_id", "=", current.member.id)
    .where("read_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return Number(result.numUpdatedRows ?? 0n);
}
