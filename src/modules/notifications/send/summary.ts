import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { CLAIM_MINUTES, type ClaimedRow } from "./claim";

/** More than this many new rows for one person in one run go out as one summary (AC-5.5). */
export const SUMMARY_AFTER = 3;

/**
 * The rows to bundle for one person: those nothing was sent for yet (a row
 * waiting for a retry isn't new). Bundled when there are more than 3.
 */
export function rowsToBundle(rows: ClaimedRow[], alreadyTried: ReadonlySet<string>): ClaimedRow[] {
  const fresh = rows.filter((row) => row.type !== "summary" && !alreadyTried.has(row.id));
  return fresh.length > SUMMARY_AFTER ? fresh : [];
}

/**
 * Bundles rows into one summary (research R4, AC-5.5): they're marked sent,
 * without a push of their own, and a `summary` row is added for the person,
 * already claimed by this run, saying how many and opening the list. The
 * rows stay in the list as they are.
 */
export async function bundle(tx: Transaction, rows: ClaimedRow[]): Promise<ClaimedRow> {
  const first = rows[0]!;
  await tx
    .updateTable("notifications.queue")
    .set({ sent_at: sql`now()`, claimed_until: null })
    .where(
      "id",
      "in",
      rows.map((row) => row.id),
    )
    .execute();
  const summary = await tx
    .insertInto("notifications.queue")
    .values({
      house_id: first.house_id,
      member_id: first.member_id,
      type: "summary",
      params: sql`(${JSON.stringify({ count: rows.length })}::text)::jsonb`,
      link: "/notifications",
      actions: [],
      deliver_after: sql`now()`,
      claimed_until: sql`now() + make_interval(mins => ${CLAIM_MINUTES})`,
    })
    .returning([
      "id",
      "house_id",
      "member_id",
      "type",
      "actor_member_id",
      "params",
      "link",
      "actions",
    ])
    .executeTakeFirstOrThrow();
  return summary as ClaimedRow;
}
