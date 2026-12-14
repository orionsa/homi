import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";

export type HistoryList = {
  id: string;
  kind: "recurring" | "quick";
  isMain: boolean;
  /** As in `ListSummary`: null on the main list and an unnamed quick list. */
  name: string | null;
  createdAt: Date;
};

/**
 * The lists history can be filtered by (spec 005, AC-5.1): every recurring
 * list, the Supermarket list first and then in their order, followed by the
 * quick lists that have a finished trip, newest first. Deleted lists are
 * left out.
 */
export async function historyLists(tx: Transaction): Promise<HistoryList[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("shopping.lists as l")
    .select(["l.id", "l.kind", "l.is_main", "l.name", "l.created_at"])
    .where("l.house_id", "=", house.id)
    .where("l.deleted_at", "is", null)
    .where((where) =>
      where.or([
        where("l.kind", "=", "recurring"),
        where.exists(
          where
            .selectFrom("shopping.trips as t")
            .select("t.id")
            .whereRef("t.list_id", "=", "l.id")
            .where("t.finished_at", "is not", null)
            .where("t.deleted_at", "is", null),
        ),
      ]),
    )
    .orderBy("l.is_main", "desc")
    .orderBy(sql`l.kind = 'quick'`)
    // Recurring lists in their order; quick lists newest first.
    .orderBy(sql`case when l.kind = 'recurring' then l.sort_order end`)
    .orderBy("l.created_at", "desc")
    .orderBy("l.id")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind === "quick" ? "quick" : "recurring",
    isMain: row.is_main,
    name: row.name,
    createdAt: row.created_at,
  }));
}
