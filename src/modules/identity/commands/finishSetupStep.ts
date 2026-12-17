import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { setupStepSchema } from "../schemas";

/**
 * Marks an onboarding step finished (spec 002, FR-005, AC-1.6, AC-1.7):
 * "you" for the signed-in member, "members", (spec 003) "money" and (spec
 * 005) "shopping" for the house (admins only). Spec 008 (research R12):
 * "notifications" is personal, like "you" (the app offers it from T006 on).
 * Finishing a step twice is fine.
 */
export async function finishSetupStep(tx: Transaction, step: unknown): Promise<void> {
  const finished = setupStepSchema.parse(step);
  const current = await getCurrentMember(tx);
  if (!current) throw new IdentityError("not-allowed");
  const personal = finished === "you" || finished === "notifications";
  if (!personal && current.member.role !== "admin") {
    throw new IdentityError("not-allowed");
  }
  await refusalsAsIdentityErrors(() =>
    tx
      .insertInto("identity.setup_steps")
      .values({
        house_id: current.house.id,
        step: finished,
        member_id: personal ? current.member.id : null,
      })
      .onConflict((conflict) => conflict.doNothing())
      .execute(),
  );
}
