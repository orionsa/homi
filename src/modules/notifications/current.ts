import type { Transaction } from "@/lib/db/transaction";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

import { NotificationError } from "./errors";

/**
 * The caller's membership and house, for every function a person calls: the
 * member always comes from here, never from the input
 * (contracts/notifications-module.md). Newcomers and removed members are
 * refused, as in finance, shopping and tasks.
 */
export async function requireMember(tx: Transaction): Promise<CurrentMember> {
  const current = await getCurrentMember(tx);
  if (!current) throw new NotificationError("not-allowed");
  return current;
}
