import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import type { SetupStep } from "../schemas";
import { getCurrentMember } from "./getCurrentMember";

/**
 * The onboarding steps the signed-in member still has to finish (spec 002,
 * FR-005, AC-1.7; research R10): their own "you" step, and the house's
 * "members" step for admins. Empty for someone without a house.
 *
 * Spec 003 (AC-8.4): also the house's "money" step ("Money basics") for
 * admins, including houses made before it existed. The app leaves it out
 * while the `finance` feature isn't released.
 *
 * Spec 005 (AC-7.3): also the house's "shopping" step, the same way; left
 * out while shopping isn't released.
 *
 * Spec 008 (AC-1.5; research R12): also the member's own "notifications"
 * step ("Install and notifications") until their first device is saved; the
 * app leaves it out while notifications aren't released.
 */
export async function getSetupChecklist(tx: Transaction): Promise<SetupStep[]> {
  const current = await getCurrentMember(tx);
  if (!current) return [];
  const finished = await tx
    .selectFrom("identity.setup_steps")
    .select(["step", "member_id"])
    .where("house_id", "=", current.house.id)
    .where(notDeleted())
    .execute();
  const done = (step: SetupStep, memberId: string | null) =>
    finished.some((row) => row.step === step && row.member_id === memberId);

  const steps: SetupStep[] = [];
  if (!done("you", current.member.id)) steps.push("you");
  if (current.member.role === "admin" && !done("members", null)) steps.push("members");
  if (current.member.role === "admin" && !done("money", null)) steps.push("money");
  if (current.member.role === "admin" && !done("shopping", null)) steps.push("shopping");
  if (!done("notifications", current.member.id)) steps.push("notifications");
  return steps;
}
