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

/**
 * The page background in light and dark (`--background` in src/ui/tokens.css;
 * src/ui/theme.test.ts keeps them equal). The installed app's loading screen
 * and the phone's status bar use these, so they match the page (AC-4.3).
 */
export const themeBackgrounds = { light: "#ffffff", dark: "#0f1115" } as const;

/**
 * The phone's bar colour (`<meta name="theme-color">`) for a theme: the page
 * background, or one per device mode when the theme follows the device.
 */
export function themeColors(theme: unknown): { media?: string; color: string }[] {
  const chosen = parseTheme(theme);
  if (chosen !== "system") return [{ color: themeBackgrounds[chosen] }];
  return [
    { media: "(prefers-color-scheme: light)", color: themeBackgrounds.light },
    { media: "(prefers-color-scheme: dark)", color: themeBackgrounds.dark },
  ];
}
