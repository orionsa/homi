import "server-only";

import { photoUrl } from "@/lib/photos/paths";
import type { HouseMember } from "@/modules/identity";
import { isMemberColor, memberLabels } from "@/ui";

import type { PickerMember } from "./ParticipantsPicker";

/** Who can take part in an event (AC-6.2): every active member, kids included, with photo and colour. */
export function pickerMembers(members: readonly HouseMember[]): PickerMember[] {
  const labels = memberLabels(members);
  return members.map((member) => ({
    id: member.id,
    name: member.displayName,
    label: labels.get(member.id) ?? member.displayName,
    color: isMemberColor(member.color) ? member.color : 1,
    photoUrl: photoUrl(member.photoPath),
  }));
}
