import type { Transaction } from "@/lib/db/transaction";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

import { GoogleError } from "./errors";

/**
 * The caller's membership and house, for every google function a person
 * calls: the house and the adult always come from here, never from the input
 * (contracts/google-module.md). Newcomers, removed members and members of a
 * deleted house are refused, and so would be a kid, who has no login today.
 */
export async function requireAdult(tx: Transaction): Promise<CurrentMember> {
  const current = await getCurrentMember(tx);
  if (!current || current.member.role === "kid") throw new GoogleError("not_allowed");
  return current;
}
