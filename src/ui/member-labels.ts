/**
 * The name shown next to a member's avatar in lists (spec 006, AC-4.1;
 * research R9; data-model.md "MemberLabel").
 *
 * Each member gets the first word of their display name. When another member
 * of the same house has the same first word (compared without letter case),
 * both are shown by their full display name instead, so "Admin A" and
 * "Admin B" never both read "Admin". Pass the house's current members.
 */
export type LabelledMember = { id: string; displayName: string };

/** The first word of a name, after trimming; a one-word name is its own first word. */
export function firstWord(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? "";
}

export function memberLabels(members: readonly LabelledMember[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const member of members) {
    const key = firstWord(member.displayName).toLocaleLowerCase();
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const labels = new Map<string, string>();
  for (const member of members) {
    const first = firstWord(member.displayName);
    const clashes = (count.get(first.toLocaleLowerCase()) ?? 0) > 1;
    labels.set(member.id, clashes ? member.displayName.trim().replace(/\s+/g, " ") : first);
  }
  return labels;
}
