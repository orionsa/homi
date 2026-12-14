import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";

/**
 * What the task form offers (spec 007, AC-1.1, AC-1.4, AC-2.1): who can do
 * it (the person themself first, as "Me", then the house's other adults and
 * admins) and who it can be for (every active member, kids included).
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
    assignees: [
      { id: me.id, name: meLabel },
      ...active
        .filter((member) => member.id !== me.id && member.hasLogin && member.role !== "kid")
        .map((member) => ({ id: member.id, name: member.displayName })),
    ],
    members: active.map((member) => ({ id: member.id, name: member.displayName })),
  };
}
