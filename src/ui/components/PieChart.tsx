import { useId } from "react";

import { formatMoney } from "@/lib/format";

import { cn } from "../lib/utils";
import {
  chartColor,
  HatchPattern,
  hatchPatternId,
  safeId,
  sharesOf,
  type ChartColor,
} from "./chart-parts";
import { ChartTable } from "./ChartTable";

export type PieSlice = {
  /** Unique among the slices (a category's id). */
  key: string;
  /** Its name, already translated. */
  label: string;
  /** In agorot, the estimated part included. */
  amount: number;
  /** The part of `amount` that isn't real yet, drawn hatched. */
  estimate?: number;
  color: ChartColor;
  /** Where its row leads (the list filtered to it); no link without it. */
  href?: string;
};

export type PieChartProps = {
  /** What the pie shows ("Expenses by category"): the hidden table's caption. */
  label: string;
  slices: readonly PieSlice[];
  /**
   * The hidden table's headers (the slices' column, amount, share, and how
   * much of it is estimated) and "estimated", already translated.
   */
  labels: { part: string; amount: string; share: string; estimate: string; estimated: string };
};

/** One drawn piece of the pie: a slice's solid or hatched part. */
type Piece = { key: string; from: number; to: number; color: ChartColor; hatched: boolean };

/**
 * Spending by category (spec 009, research R6; AC-3.3): slices as SVG arcs
 * in each category's colour, in proportion to their amounts, starting at the
 * top and going clockwise, with each slice's estimated part hatched. Under
 * it, a row per slice with its name, amount and share: the rows are what
 * people tap (a thin slice is too small on a phone), each a link when it has
 * one. The drawing itself is hidden from screen readers; the rows and the
 * hidden table say its numbers (AC-3.9).
 */
export function PieChart({ label, slices, labels }: PieChartProps) {
  const chartId = safeId(useId());
  const amounts = slices.map((slice) => Math.max(0, slice.amount));
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const shares = sharesOf(amounts);
  const hasEstimate = (slice: PieSlice) => (slice.estimate ?? 0) > 0;

  const pieces: Piece[] = [];
  let at = 0;
  slices.forEach((slice, index) => {
    if (total === 0 || amounts[index] === 0) return;
    const estimate = Math.min(Math.max(0, slice.estimate ?? 0), amounts[index]!);
    const realEnd = at + (amounts[index]! - estimate) / total;
    const end = at + amounts[index]! / total;
    if (realEnd > at) {
      pieces.push({ key: slice.key, from: at, to: realEnd, color: slice.color, hatched: false });
    }
    if (end > realEnd) {
      pieces.push({ key: slice.key, from: realEnd, to: end, color: slice.color, hatched: true });
    }
    at = end;
  });
  const hatchedColors = [...new Set(slices.filter(hasEstimate).map((slice) => slice.color))];

  return (
    <div className="flex w-full flex-col gap-3">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        className="mx-auto size-40 shrink-0"
        data-chart="pie"
      >
        <defs>
          {hatchedColors.map((color) => (
            <HatchPattern
              key={color}
              id={hatchPatternId(chartId, color)}
              color={color}
              // The pie is 100 units drawn 160 px wide (size-40).
              unitsPerPixel={100 / 160}
            />
          ))}
        </defs>
        {total === 0 ? (
          <circle cx="50" cy="50" r="50" fill="var(--muted)" />
        ) : (
          pieces.map((piece, index) => (
            <path
              key={index}
              d={wedge(piece.from, piece.to)}
              fill={
                piece.hatched
                  ? `url(#${hatchPatternId(chartId, piece.color)})`
                  : chartColor(piece.color)
              }
              stroke="var(--card)"
              strokeWidth="0.5"
              data-slice={piece.key}
              data-part={piece.hatched ? "estimate" : "real"}
              data-from={piece.from.toFixed(4)}
              data-to={piece.to.toFixed(4)}
            />
          ))
        )}
      </svg>
      <ul className="flex flex-col divide-y divide-border look:divide-y-0">
        {slices.map((slice, index) => {
          const row = (
            <>
              <span
                aria-hidden="true"
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: chartColor(slice.color) }}
              />
              <span className="min-w-0 flex-1 text-foreground [overflow-wrap:anywhere]">
                {slice.label}
              </span>
              <bdi dir="ltr" className="font-semibold text-foreground">
                {formatMoney(slice.amount)}
              </bdi>
              <span className="w-10 shrink-0 text-end text-muted-foreground">{shares[index]}%</span>
            </>
          );
          const rowClass =
            "flex min-h-11 items-center gap-2 rounded-md px-1 py-2 text-caption look:rounded-lg";
          return (
            <li key={slice.key} data-slice={slice.key}>
              {slice.href ? (
                <a
                  href={slice.href}
                  className={cn(
                    rowClass,
                    "hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  )}
                >
                  {row}
                </a>
              ) : (
                <div className={rowClass}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      <ChartTable
        caption={label}
        columns={[labels.part, labels.amount, labels.share, labels.estimate]}
        rows={slices.map((slice, index) => ({
          label: slice.label,
          cells: [
            { amount: slice.amount },
            { text: `${shares[index]}%` },
            hasEstimate(slice) ? { amount: slice.estimate!, estimated: true } : null,
          ],
        }))}
        estimatedLabel={labels.estimated}
      />
    </div>
  );
}

/** A point on the pie's edge, `turn` of the way round from the top, clockwise. */
function point(turn: number): string {
  const angle = turn * 2 * Math.PI;
  return `${(50 + 50 * Math.sin(angle)).toFixed(3)} ${(50 - 50 * Math.cos(angle)).toFixed(3)}`;
}

/** The wedge from `from` to `to` (fractions of a turn). A whole turn is drawn as two halves. */
function wedge(from: number, to: number): string {
  if (to - from >= 0.99999) {
    return `M 50 50 L ${point(0)} A 50 50 0 1 1 ${point(0.5)} A 50 50 0 1 1 ${point(0)} Z`;
  }
  const large = to - from > 0.5 ? 1 : 0;
  return `M 50 50 L ${point(from)} A 50 50 0 ${large} 1 ${point(to)} Z`;
}
