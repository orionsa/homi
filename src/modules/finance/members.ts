import type { Transaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";

import { FinanceError } from "./errors";

/**
 * Who may be named on money records (spec 003, AC-1.4; research R12). Read
 * through the identity module, which owns members. Old records keep pointing
 * to former members; only a newly chosen person is checked here.
 */

/** A payer (or an income's owner): an active adult or admin of the house. */
export const assertActiveAdult = (tx: Transaction, memberId: string): Promise<void> =>
  assertActiveAdults(tx, [memberId]);

/** As `assertActiveAdult`, for several people at once. */
export async function assertActiveAdults(
  tx: Transaction,
  memberIds: readonly string[],
): Promise<void> {
  const members = await listMembers(tx);
  const adults = new Set(
    members.filter((member) => member.hasLogin && member.role !== "kid").map(({ id }) => id),
  );
  if (memberIds.some((id) => !adults.has(id))) throw new FinanceError("invalid-member");
}

/** "For whom": active members of the house, kids included. */
export async function assertActiveMembers(
  tx: Transaction,
  memberIds: readonly string[],
): Promise<void> {
  if (memberIds.length === 0) return;
  const active = new Set((await listMembers(tx)).map((member) => member.id));
  if (memberIds.some((id) => !active.has(id))) throw new FinanceError("invalid-member");
}
