import type { HouseMember } from "@/modules/identity";
import { memberLabels } from "@/ui";

/**
 * The name shown next to a member's avatar in money's lists (spec 006,
 * AC-4.1): their first name, or their full name when another current member
 * shares it. A former member, or anyone not found among the current members,
 * is shown by their full name.
 */
export function memberLabeler(members: readonly HouseMember[]) {
  const labels = memberLabels(members);
  const byName = new Map(members.map((member) => [member.displayName, labels.get(member.id)]));
  // With an id, only that member's own label; without one (income's owners), by name.
  return (who: { id?: string; name: string }): string =>
    (who.id ? labels.get(who.id) : byName.get(who.name)) ?? who.name;
}
