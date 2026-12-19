import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";

/**
 * The car names already used on the house's live documents, once each and
 * sorted, offered as suggestions so a car is written the same way (AC-1.4).
 */
export async function listCarLabels(tx: Transaction): Promise<string[]> {
  const { house } = await requireMember(tx);
  const rows = await tx
    .selectFrom("documents.documents")
    .select("car_label")
    .distinct()
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .where("car_label", "is not", null)
    .execute();
  return rows.map((row) => row.car_label!).sort((a, b) => a.localeCompare(b));
}
