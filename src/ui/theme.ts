import { defaultPalette, parsePalette, type PaletteId } from "./palettes";

/**
 * Light, dark or follow the device (spec 001, FR-012, research R5).
 *
 * The theme is applied on the server as a class on <html>, so the first paint
 * already has the right colours; no flash and no script. src/ui/tokens.css
 * turns the class into colours:
 *   "system" → follows the device's setting and switches without a reload
 *   "light" / "dark" → always that, whatever the device says
 * The stored values match identity.members.theme.
 */
export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];
export const defaultTheme: Theme = "system";

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (themes as readonly string[]).includes(value);
}

/** A stored value as a theme; anything unknown falls back to following the device. */
export function parseTheme(value: unknown): Theme {
  return isTheme(value) ? value : defaultTheme;
}

/** The attributes <html> needs for a theme and a house accent palette. */
export function htmlThemeAttributes(
  theme: unknown = defaultTheme,
  palette: unknown = defaultPalette,
): { className: Theme; "data-palette": PaletteId } {
  return { className: parseTheme(theme), "data-palette": parsePalette(palette) };
}
