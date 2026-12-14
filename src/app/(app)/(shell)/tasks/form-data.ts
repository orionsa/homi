import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";

/**
 * What the task form offers (spec 007, AC-1.1, AC-1.4): who can do it (for
 * now the person themself, "Me"; others come with assigning, T008) and who
 * it can be for (every active member, kids included).
 */
export async function taskFormData(
  tx: Transaction,
  me: { id: string },
  meLabel: string,
): Promise<{
  assignees: { id: string; name: string }[];
  members: { id: string; name: string }[];
}> {
  const active = await listMembers(tx);
  return {
    assignees: [{ id: me.id, name: meLabel }],
    members: active.map((member) => ({ id: member.id, name: member.displayName })),
  };
}
