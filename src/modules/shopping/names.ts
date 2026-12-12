/**
 * Item and list names (spec 005, research R3). One rule here and in the
 * database (migration 0014): a name is stored trimmed, with inner runs of
 * spaces made one, and otherwise as typed; its `name_key` is the same name in
 * lowercase. Two names are "the same" (no duplicates, suggestions) when their
 * keys are equal: "Milk", " milk " and "MILK" are one item.
 */

/**
 * Everything either side counts as a space. JavaScript's `\s` and the
 * database's `\s` differ: the database also counts U+0085 (next line) and
 * U+001C–U+001F (separators), so those are treated as spaces here too.
 * Otherwise the app would accept a name the database refuses.
 */
const SPACES = /[\s\u0085\u001c-\u001f]+/g;

/** "  Oat   milk " → "Oat milk". */
export function normalizeName(name: string): string {
  return name.replace(SPACES, " ").trim();
}

/** "  Oat   MILK " → "oat milk": the database's `name_key` for the same name. */
export function nameKey(name: string): string {
  return normalizeName(name).toLowerCase();
}
