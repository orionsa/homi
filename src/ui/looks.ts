import type { PaletteId } from "./palettes";

/**
 * The two looks a house can choose from (spec 012; contracts/look.md). Their
 * colours, corners and typeface are in src/ui/tokens.css, under
 * [data-look="…"]; src/ui/contrast.test.ts keeps the two lists equal.
 */
export const looks = ["ocean", "night"] as const;
export type LookId = (typeof looks)[number];
export const defaultLook: LookId = "ocean";

export function isLook(value: unknown): value is LookId {
  return typeof value === "string" && (looks as readonly string[]).includes(value);
}

/** A stored value as a look; anything unknown falls back to Ocean. */
export function parseLook(value: unknown): LookId {
  return isLook(value) ? value : defaultLook;
}

/**
 * Which design a page is drawn in: today's, in the house's accent palette, or
 * one of the two looks. Decided once per request by getDesign()
 * (src/lib/look.ts). Today's design goes when the old one is removed (T015).
 */
export type Design = { kind: "current"; palette: PaletteId } | { kind: "look"; look: LookId };
