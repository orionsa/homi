import type { Role } from "@/modules/identity";

/**
 * What the assistant knows about a house while it reads one message (spec 016,
 * AC-5.6): the names it may send to the AI, with the ids it never sends. Names
 * are already in the writer's language.
 */
export type HouseNames = {
  writerId: string;
  members: { id: string; name: string; role: Role }[];
  /** The recurring lists first, in the house's order; then the open quick lists. */
  lists: { id: string; name: string; recurring: boolean }[];
  categories: { id: string; name: string }[];
  stores: { id: string; name: string }[];
  /** Which parts of Homi are released (spec 016, edge cases). */
  released: { tasks: boolean; shopping: boolean; money: boolean };
};

export type LabelKind = "members" | "lists" | "categories" | "stores";

const PREFIX: Record<LabelKind, string> = {
  members: "m",
  lists: "l",
  categories: "c",
  stores: "s",
};

/** The short label the AI sees instead of an id: the third member is "m3". */
export const labelOf = (kind: LabelKind, index: number): string => `${PREFIX[kind]}${index + 1}`;

/** What a label stands for, or undefined for one Homi never sent (AC-6.2). */
export function byLabel<Kind extends LabelKind>(
  names: HouseNames,
  kind: Kind,
  label: string,
): HouseNames[Kind][number] | undefined {
  const index = names[kind].findIndex((_, at) => labelOf(kind, at) === label.trim());
  return index < 0 ? undefined : (names[kind][index] as HouseNames[Kind][number]);
}

/** Members who can do a task or pay: everyone but kids. */
export const adultsOf = (names: HouseNames) => names.members.filter(({ role }) => role !== "kid");

/** For comparing names a person typed: no case, no extra spaces. */
export const sameText = (text: string): string =>
  text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
