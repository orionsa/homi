/**
 * The fixed item groups (spec 005, AC-3.3; research R1), in the order lists
 * and shopping mode show them. The database allows exactly these keys
 * (`shopping.group_key`, migration 0014); their names are translated in
 * messages/*.json "shoppingGroups".
 */
export const GROUP_KEYS = [
  "produce",
  "dairy",
  "bakery",
  "meat_fish",
  "pantry",
  "frozen",
  "drinks",
  "snacks",
  "cleaning",
  "personal_care",
  "baby",
  "other",
] as const;

export type GroupKey = (typeof GROUP_KEYS)[number];

/** The group of an item whose name is new to the house (AC-1.3). */
export const DEFAULT_GROUP: GroupKey = "other";

export function isGroupKey(value: unknown): value is GroupKey {
  return typeof value === "string" && (GROUP_KEYS as readonly string[]).includes(value);
}

/** For sorting: a group's place in AC-3.3's order. */
export function groupOrder(key: GroupKey): number {
  return GROUP_KEYS.indexOf(key);
}
