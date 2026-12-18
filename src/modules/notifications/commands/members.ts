import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsNotificationErrors } from "../errors";
import { idSchema } from "../schemas";

/**
 * When a member is removed from the house or leaves it (spec 008, AC-6.1;
 * research R10). Called by the remove and leave actions with
 * `tasks.releaseMemberTasks`, before identity's own change, in the same
 * transaction: identity can't call notifications.
 *
 * Their notifications not yet sent are withdrawn (nothing more reaches
 * their phones) and their devices are turned off. The database function
 * allows it for an admin of their house, or the member themself leaving.
 */
export async function releaseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = idSchema.parse(memberId);
  await refusalsAsNotificationErrors(() =>
    sql`select notifications.release_member(${member}::uuid)`.execute(tx),
  );
}

/**
 * Erasing a person's account (spec 008, AC-6.2; research R10), for the
 * account-erasure path only (a system transaction): their devices, their
 * list, its deliveries, their types and quiet hours are removed for good,
 * the constitution's one exception to soft delete. In others' "commented on"
 * notifications the start of their comment is cleared; those rows read
 * "deleted member" once the person's member row is erased.
 */
export async function eraseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = idSchema.parse(memberId);
  await sql`select notifications.erase_member(${member}::uuid)`.execute(tx);
}
