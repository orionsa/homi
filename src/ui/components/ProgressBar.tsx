import { formatMoney } from "@/lib/format";

import { hatchBackground } from "../hatch";
import { cn } from "../lib/utils";
import { chartColor } from "./chart-parts";
import { ChartTable } from "./ChartTable";

export type ProgressBarTone = "normal" | "warning" | "over";

export type ProgressBarLabels = {
  /** The hidden table's headers: the parts' column and the amounts' ("Amount"). */
  part: string;
  amount: string;
  /** The rows: what's spent, how much of it is estimated, and the budget. */
  value: string;
  estimate: string;
  max: string;
  /** Said after an estimated amount ("estimated"). */
  estimated: string;
  /** "Over budget by ₪10.00", given the amount over, already formatted. */
  overBy: (amount: string) => string;
};

export type ProgressBarProps = {
  /** What the bar measures (a category's name): the hidden table's caption. */
  label: string;
  /** Spent so far, in agorot, the estimated part included. */
  value: number;
  /** The budget, in agorot, above 0. */
  max: number;
  /** The part of `value` that isn't real yet (expected or estimated), drawn hatched. */
  estimate?: number;
  /** `warning` from 80%, `over` above 100% (finance's `budgetTone`). */
  tone?: ProgressBarTone;
  /** Every word, already translated. */
  labels: ProgressBarLabels;
};

const toneColor = {
  normal: chartColor("accent"),
  warning: chartColor("warning"),
  over: chartColor("danger"),
} as const;

/**
 * A budget's bar (spec 009, research R6; AC-4.1, AC-4.3): how much of `max`
 * is spent, filling from the start edge (from the right in Hebrew). The real
 * part is solid, the estimated part hatched after it. Past 100% the bar is
 * full, and in the over-budget tone it says in words by how much, never by
 * colour alone. The numbers are also in a hidden table (AC-3.9).
 */
export function ProgressBar({
  label,
  value,
  max,
  estimate = 0,
  tone = "normal",
  labels,
}: ProgressBarProps) {
  const total = Math.max(0, value);
  const notYetReal = Math.min(Math.max(0, estimate), total);
  const real = total - notYetReal;
  // Widths as a share of the budget, at most the whole bar.
  const filled = Math.min(total, max) / max;
  const realWidth = Math.min(real, max) / max;
  const estimateWidth = filled - realWidth;
  const color = toneColor[tone];
  const over = total - max;

  return (
    <div className="flex w-full flex-col gap-1">
      <div
        aria-hidden="true"
        data-tone={tone}
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted"
      >
        {realWidth > 0 ? (
          <div
            data-part="real"
            className="absolute inset-y-0 start-0"
            style={{ width: percent(realWidth), backgroundColor: color }}
          />
        ) : null}
        {estimateWidth > 0 ? (
          <div
            data-part="estimate"
            className="absolute inset-y-0"
            style={{
              insetInlineStart: percent(realWidth),
              width: percent(estimateWidth),
              ...hatchBackground(color),
            }}
          />
        ) : null}
      </div>
      {tone === "over" ? (
        <span className={cn("text-caption font-semibold text-danger")}>
          {labels.overBy(formatMoney(Math.max(0, over)))}
        </span>
      ) : null}
      <ChartTable
        caption={label}
        columns={[labels.part, labels.amount]}
        rows={[
          { label: labels.value, cells: [{ amount: total }] },
          ...(notYetReal > 0
            ? [{ label: labels.estimate, cells: [{ amount: notYetReal, estimated: true }] }]
            : []),
          { label: labels.max, cells: [{ amount: max }] },
        ]}
        estimatedLabel={labels.estimated}
      />
    </div>
  );
}

function percent(share: number): string {
  return `${(share * 100).toFixed(2)}%`;
}
