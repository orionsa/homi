import type { Transaction } from "@/lib/db/transaction";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

import { ShoppingError } from "./errors";

/**
 * The caller's membership and house, for every shopping function: the house
 * always comes from here, never from the input (contracts/shopping-module.md).
 * Newcomers and removed members are refused, as in the finance module.
 */
export async function requireMember(tx: Transaction): Promise<CurrentMember> {
  const current = await getCurrentMember(tx);
  if (!current) throw new ShoppingError("not-allowed");
  return current;
}
