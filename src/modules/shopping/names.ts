/**
 * Item and list names (spec 005, research R3). One rule here and in the
 * database (migration 0014): a name is stored trimmed, with inner runs of
 * spaces made one, and otherwise as typed; its `name_key` is the same name in
 * lowercase. Two names are "the same" (no duplicates, suggestions) when their
 * keys are equal: "Milk", " milk " and "MILK" are one item.
 */

/** "  Oat   milk " → "Oat milk". */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** "  Oat   MILK " → "oat milk": the database's `name_key` for the same name. */
export function nameKey(name: string): string {
  return normalizeName(name).toLowerCase();
}
