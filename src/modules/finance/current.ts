import type { Transaction } from "@/lib/db/transaction";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

import { FinanceError } from "./errors";

/**
 * The caller's membership and house, for every finance function: the house
 * always comes from here, never from the input (contracts/finance-module.md).
 * Newcomers and removed members are refused.
 */
export async function requireMember(tx: Transaction): Promise<CurrentMember> {
  const current = await getCurrentMember(tx);
  if (!current) throw new FinanceError("not-allowed");
  return current;
}

/**
 * As `requireMember`, for what only adults may read: the export of all the
 * house's money (spec 011, AC-6.1). A kid has no login today; this keeps
 * them out if that ever changes.
 */
export async function requireAdult(tx: Transaction): Promise<CurrentMember> {
  const current = await requireMember(tx);
  if (current.member.role === "kid") throw new FinanceError("not-allowed");
  return current;
}
