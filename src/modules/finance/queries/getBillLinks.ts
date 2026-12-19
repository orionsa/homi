import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { idSchema } from "../schemas";
import { summarize } from "./billSummary";
import { loadBills } from "./loadBills";

/** A bill as a document shows its link (spec 010, AC-1.7; research R8). */
export type BillLink = {
  id: string;
  name: string;
  /** Agorot per payment: the next payment's amount (a variable bill's latest estimate). */
  amount: number;
  /** A variable bill's amount is an estimate: shown as "about". */
  isFixed: boolean;
  /** Not deleted and not ended: the only bills a document shows and may be linked to. */
  live: boolean;
};

/**
 * For each of these ids that is one of the caller's house's bills: its
 * name, its amount per payment, and whether it's live (spec 010, research
 * R8). Deleted bills are included, marked not live, so a document can tell
 * "gone" from "never there"; ids of other houses or unknown ids are left
 * out. Read only: documents keep a plain id and never read finance's tables.
 */
export async function getBillLinks(
  tx: Transaction,
  billIds: readonly string[],
): Promise<Map<string, BillLink>> {
  const { house } = await requireMember(tx);
  const ids = idSchema
    .array()
    .max(500)
    .parse([...new Set(billIds)]);
  const links = new Map<string, BillLink>();
  if (ids.length === 0) return links;
  const today = todayIn(house.timeZone);
  for (const loaded of await loadBills(tx, house.id, { billIds: ids, includeDeleted: true })) {
    const summary = summarize(loaded, today, new Map());
    links.set(loaded.id, {
      id: loaded.id,
      name: loaded.name,
      amount: summary.amount,
      isFixed: summary.isFixed,
      live: loaded.deletedAt === null && summary.nextDueOn !== null,
    });
  }
  return links;
}
