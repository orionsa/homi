import { categoryColorValue, type CategoryColor } from "../category-colors";
import { HATCH, hatchTint } from "../hatch";

/**
 * What the chart components share (spec 009, research R6): their colours,
 * how a total is split into whole percentages, and the SVG hatch.
 */

/** A chart colour: a category's colour (1–12, the member colours) or a token. */
export type ChartColor =
  CategoryColor | "accent" | "warning" | "danger" | "info" | "success" | "muted";

/** The CSS colour of a chart colour, from the design tokens (src/ui/tokens.css). */
export function chartColor(color: ChartColor): string {
  if (typeof color === "number") return categoryColorValue(color);
  if (color === "muted") return "var(--muted-foreground)";
  return `var(--${color})`;
}

/**
 * Each amount's share of their total as whole percentages that add up to
 * exactly 100 (largest remainders first), so a legend never says 99% or
 * 101% in all. All zero when the total is zero.
 */
export function sharesOf(amounts: readonly number[]): number[] {
  const total = amounts.reduce((sum, amount) => sum + Math.max(0, amount), 0);
  if (total === 0) return amounts.map(() => 0);
  const exact = amounts.map((amount) => (Math.max(0, amount) * 100) / total);
  const shares = exact.map(Math.floor);
  let left = 100 - shares.reduce((sum, share) => sum + share, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left === 0) break;
    shares[index]! += 1;
    left -= 1;
  }
  return shares;
}

/** React's `useId` made safe inside `url(#…)`: letters and digits only. */
export function safeId(id: string): string {
  return `chart${id.replace(/[^A-Za-z0-9]/g, "")}`;
}

/** The id of a colour's hatch pattern inside one chart (`chart` keeps ids unique on the page). */
export function hatchPatternId(chart: string, color: ChartColor): string {
  return `${chart}-hatch-${color}`;
}

/**
 * The hatch as an SVG `<pattern>`, for a chart's `<defs>`: the same stripes,
 * gap, angle and tint as `hatchBackground` (src/ui/hatch.ts). Fill an
 * estimated part with `url(#<id>)`.
 */
export function HatchPattern({
  id,
  color,
  unitsPerPixel = 1,
}: {
  id: string;
  color: ChartColor;
  /**
   * How many of the SVG's units one screen pixel is, so the stripes are as
   * thin as on the bars however large the chart is drawn.
   */
  unitsPerPixel?: number;
}) {
  const css = chartColor(color);
  const stripe = HATCH.stripe * unitsPerPixel;
  const size = (HATCH.stripe + HATCH.gap) * unitsPerPixel;
  return (
    <pattern
      id={id}
      patternUnits="userSpaceOnUse"
      width={size}
      height={size}
      patternTransform={`rotate(${HATCH.angle})`}
    >
      <rect width={size} height={size} fill={css} />
      <rect width={stripe} height={size} fill={hatchTint(css)} />
    </pattern>
  );
}
