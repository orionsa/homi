import type { Transaction } from "@/lib/db/transaction";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

import { AssistantError } from "./errors";

/**
 * The caller's membership and house, for every assistant function: they always
 * come from here, never from a message, a button or the AI (AC-5.1).
 */
export async function requireAdult(tx: Transaction): Promise<CurrentMember> {
  const current = await getCurrentMember(tx);
  if (!current || current.member.role === "kid") throw new AssistantError("not_allowed");
  return current;
}
