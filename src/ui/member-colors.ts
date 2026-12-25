/**
 * The 12 member colours (spec 001, FR-016). The number is stored in
 * identity.members.color; the colours are in src/ui/tokens.css. Each one is a
 * background for white initials, in light and dark.
 */
export const memberColors = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export type MemberColor = (typeof memberColors)[number];

export function isMemberColor(value: unknown): value is MemberColor {
  return typeof value === "number" && (memberColors as readonly number[]).includes(value);
}

/**
 * The Tailwind background class for each member colour. Written out in full
 * because Tailwind only generates classes it finds spelt out in the code.
 */
export const memberColorBackground: Record<MemberColor, string> = {
  1: "bg-member-1",
  2: "bg-member-2",
  3: "bg-member-3",
  4: "bg-member-4",
  5: "bg-member-5",
  6: "bg-member-6",
  7: "bg-member-7",
  8: "bg-member-8",
  9: "bg-member-9",
  10: "bg-member-10",
  11: "bg-member-11",
  12: "bg-member-12",
};

/**
 * The same colours, lighter, for bars on the summary card (spec 012, research
 * R5): the exact ones are too close to the card. New look only.
 */
export const memberBarBackground: Record<MemberColor, string> = {
  1: "bg-member-bar-1",
  2: "bg-member-bar-2",
  3: "bg-member-bar-3",
  4: "bg-member-bar-4",
  5: "bg-member-bar-5",
  6: "bg-member-bar-6",
  7: "bg-member-bar-7",
  8: "bg-member-bar-8",
  9: "bg-member-bar-9",
  10: "bg-member-bar-10",
  11: "bg-member-bar-11",
  12: "bg-member-bar-12",
};
