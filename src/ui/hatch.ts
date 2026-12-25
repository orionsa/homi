/**
 * The one way every chart draws an estimated or expected amount (spec 009,
 * research R6; AC-3.6): thin, lighter diagonal stripes over the part's own
 * full colour, so the part still reads as its colour (a category's slice, a
 * budget's bar) and the estimate is only a texture (the product owner,
 * 2026-12-19: the old stripes over a faint tint looked loud in the pie). Progress and share bars use it as a CSS background;
 * SVG charts use the same stripes as a `<pattern>` (see `HatchPattern` in
 * components/chart-parts.tsx), so "estimated" looks the same everywhere.
 *
 * Colours are CSS colours from the design tokens, such as `var(--accent)`
 * or `var(--member-3)`.
 */

/**
 * The stripes' width and the gap between them, in screen pixels, their angle,
 * and how much of the colour is in the stripes (the rest is the card's colour).
 */
export const HATCH = { stripe: 1.5, gap: 4, angle: 45, tint: 55 } as const;

/** The stripes' colour: the part's colour lightened towards the card. */
export function hatchTint(color: string): string {
  return `color-mix(in srgb, ${color} ${HATCH.tint}%, var(--card))`;
}

/** The hatched look as CSS background properties, for a bar's estimated part. */
export function hatchBackground(color: string): {
  backgroundColor: string;
  backgroundImage: string;
} {
  const end = HATCH.stripe + HATCH.gap;
  return {
    backgroundColor: color,
    backgroundImage: `repeating-linear-gradient(${HATCH.angle}deg, ${hatchTint(color)} 0 ${HATCH.stripe}px, transparent ${HATCH.stripe}px ${end}px)`,
  };
}

/**
 * The same stripes on the summary card (spec 012, research R8): white lines
 * over the colour of an empty bar, so an estimated bar stands apart from a
 * solid one and from an empty one.
 */
export const hatchOnHero = {
  backgroundColor: "var(--hero-bar)",
  backgroundImage: `repeating-linear-gradient(${HATCH.angle}deg, var(--hero-foreground) 0 ${HATCH.stripe}px, transparent ${HATCH.stripe}px ${HATCH.stripe + HATCH.gap}px)`,
} as const;
