import type { Design, LookId } from "./looks";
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
 * The attributes <html> needs for a theme and a design (spec 012,
 * contracts/look.md): `data-look` only for a look, `data-palette` only for
 * today's design.
 */
export function htmlDesignAttributes(
  theme: unknown,
  design: Design,
): { className: Theme; "data-palette"?: PaletteId; "data-look"?: LookId } {
  if (design.kind === "current") return htmlThemeAttributes(theme, design.palette);
  return { className: parseTheme(theme), "data-look": design.look };
}

/**
 * The page background in light and dark (`--background` in src/ui/tokens.css;
 * src/ui/theme.test.ts keeps them equal). The installed app's loading screen
 * and the phone's status bar use these, so they match the page (AC-4.3).
 */
export const themeBackgrounds = { light: "#ffffff", dark: "#0f1115" } as const;

/** The same for each look (spec 012). */
export const lookBackgrounds = {
  ocean: { light: "#edf3f5", dark: "#06131a" },
  night: { light: "#efeff6", dark: "#0b0c1a" },
} as const satisfies Record<LookId, { light: string; dark: string }>;

/**
 * The phone's bar colour (`<meta name="theme-color">`) for a theme: the page
 * background in the page's design (today's if left out), or one per device
 * mode when the theme follows the device.
 */
export function themeColors(theme: unknown, design?: Design): { media?: string; color: string }[] {
  const chosen = parseTheme(theme);
  const backgrounds = design?.kind === "look" ? lookBackgrounds[design.look] : themeBackgrounds;
  if (chosen !== "system") return [{ color: backgrounds[chosen] }];
  return [
    { media: "(prefers-color-scheme: light)", color: backgrounds.light },
    { media: "(prefers-color-scheme: dark)", color: backgrounds.dark },
  ];
}
