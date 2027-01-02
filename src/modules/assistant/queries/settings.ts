import type { Transaction } from "@/lib/db/transaction";
import { getMemberLabels } from "@/modules/identity";

import { requireAdult } from "../current";

export type AssistantSettings = {
  isOn: boolean;
  /** Who turned it on or off last, and when; null if nobody ever did. */
  changed: { by: string | null; at: Date } | null;
};

/** Whether the caller's house uses the assistant (spec 016, AC-1.1, AC-1.2). */
export async function getAssistantSettings(tx: Transaction): Promise<AssistantSettings> {
  const { house } = await requireAdult(tx);
  const row = await tx
    .selectFrom("assistant.house_settings")
    .select(["is_on", "updated_at", "updated_by"])
    .where("house_id", "=", house.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) return { isOn: false, changed: null };
  const labels = await getMemberLabels(tx, row.updated_by ? [row.updated_by] : []);
  return {
    isOn: row.is_on,
    changed: {
      by: (row.updated_by && labels.get(row.updated_by)?.name) || null,
      at: row.updated_at,
    },
  };
}
