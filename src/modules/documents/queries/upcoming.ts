import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { selectDocuments, toSummaries, type DocumentSummary } from "./list";

/**
 * Today's "Renewals" (spec 010, AC-7.1; contracts/documents-module.md,
 * `listUpcomingRenewals`): the house's live documents in "Renew soon" or
 * "Expired" whose renewal isn't done, expired first, then soonest (by expiry
 * date; ties by name). A document whose task is done but whose new date
 * wasn't entered ("Renewed? Enter the new expiry date") is done here: the
 * document itself asks for the date. Two reads, as the list (research R12).
 */
export async function listUpcomingRenewals(
  tx: Transaction,
  now: Date = new Date(),
): Promise<DocumentSummary[]> {
  const { house } = await requireMember(tx);
  const today = todayIn(house.timeZone, now);
  // Inside its window or past its expiry date: expiry date − lead days ≤ today.
  const rows = await selectDocuments(tx, house.id)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`expires_on - lead_days <= ${today}::date`)
    .execute();
  const { summaries } = await toSummaries(tx, house, rows, now);
  return summaries
    .filter((document) => document.state !== "waiting_for_date")
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn) || a.name.localeCompare(b.name));
}
