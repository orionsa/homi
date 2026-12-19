import "server-only";

import type { HouseMember } from "@/modules/identity";
import { memberLabels } from "@/ui";

import type { FormMember } from "./DocumentForm";

/** Who a document can be for (AC-1.3): every active member, kids included, by their short name. */
export function formMembers(members: readonly HouseMember[]): FormMember[] {
  const labels = memberLabels(members);
  return members.map((member) => ({
    id: member.id,
    label: labels.get(member.id) ?? member.displayName,
  }));
}
