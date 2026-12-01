/**
 * The house accent palettes (spec 001, FR-015). The ids are stored in
 * identity.houses.accent_palette; the colours are in src/ui/tokens.css.
 */
export const palettes = ["teal", "indigo", "rose", "amber", "emerald", "slate"] as const;
export type PaletteId = (typeof palettes)[number];
export const defaultPalette: PaletteId = "teal";

export function isPalette(value: unknown): value is PaletteId {
  return typeof value === "string" && (palettes as readonly string[]).includes(value);
}

/** A stored value as a palette; anything unknown falls back to the default. */
export function parsePalette(value: unknown): PaletteId {
  return isPalette(value) ? value : defaultPalette;
}
