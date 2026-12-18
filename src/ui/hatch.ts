/**
 * The one way every chart draws an estimated or expected amount (spec 009,
 * research R6; AC-3.6): thin diagonal stripes in the part's own colour over
 * a faint tint of it. Progress and share bars use it as a CSS background;
 * SVG charts use the same stripes as a `<pattern>` (see `HatchPattern` in
 * components/chart-parts.tsx), so "estimated" looks the same everywhere.
 *
 * Colours are CSS colours from the design tokens, such as `var(--accent)`
 * or `var(--member-3)`.
 */

/** The stripes' width and the gap between them, in pixels, and their angle. */
export const HATCH = { stripe: 2, gap: 4, angle: 45, tint: 25 } as const;

/** The faint tint under the stripes: the colour at `HATCH.tint` percent. */
export function hatchTint(color: string): string {
  return `color-mix(in srgb, ${color} ${HATCH.tint}%, transparent)`;
}

/** The hatched look as CSS background properties, for a bar's estimated part. */
export function hatchBackground(color: string): {
  backgroundColor: string;
  backgroundImage: string;
} {
  const end = HATCH.stripe + HATCH.gap;
  return {
    backgroundColor: hatchTint(color),
    backgroundImage: `repeating-linear-gradient(${HATCH.angle}deg, ${color} 0 ${HATCH.stripe}px, transparent ${HATCH.stripe}px ${end}px)`,
  };
}
