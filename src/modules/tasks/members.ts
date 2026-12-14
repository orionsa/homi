import type { Transaction } from "@/lib/db/transaction";
import { listActiveMemberIds } from "@/modules/identity";

import { TaskError } from "./errors";

/**
 * Who may be named on a task (spec 007, AC-1.1). Read through the identity
 * module, which owns members. Old tasks keep pointing to former members;
 * only a newly chosen person is checked here.
 */

/** "For whom": active members of the house, kids included. */
export async function assertActiveMembers(
  tx: Transaction,
  houseId: string,
  memberIds: readonly string[],
): Promise<void> {
  if (memberIds.length === 0) return;
  const active = await listActiveMemberIds(tx, houseId);
  if (memberIds.some((id) => !active.has(id))) throw new TaskError("invalid");
}
