import type { Transaction } from "@/lib/db/transaction";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

import { DocumentError } from "./errors";

/**
 * The caller's membership and house, for every documents function used by
 * the app: the house always comes from here, never from the input
 * (contracts/documents-module.md). Newcomers and removed members are refused.
 */
export async function requireMember(tx: Transaction): Promise<CurrentMember> {
  const current = await getCurrentMember(tx);
  if (!current) throw new DocumentError("not-allowed");
  return current;
}
