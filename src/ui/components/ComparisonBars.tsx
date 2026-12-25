import { formatMoney } from "@/lib/format";

import { cn } from "../lib/utils";
import { chartColor } from "./chart-parts";
import { ChartTable } from "./ChartTable";

export type ComparisonRow = {
  /** Unique among the rows (a category's id). */
  key: string;
  /** Its name, already translated. */
  label: string;
  /** The change in agorot: above zero when it went up. */
  change: number;
  /** The change in whole percent, or "new" when there was nothing before. */
  percent: number | "new";
  /** Where the row leads; no link without it. */
  href?: string;
};

export type ComparisonBarsProps = {
  /** What's compared ("Compared with last month"): the hidden table's caption. */
  label: string;
  /** Largest change first, as the finance module orders them. */
  rows: readonly ComparisonRow[];
  /** The hidden table's headers, the word for "new", and "estimated". */
  labels: { part: string; change: string; percent: string; new: string; estimated: string };
};

/** "+₪120.00" or "-₪45.50": the sign is always shown. */
function signedMoney(agorot: number): string {
  return agorot > 0 ? `+${formatMoney(agorot)}` : formatMoney(agorot);
}

/** "+15%", "-100%", or the word for "new". */
function percentText(percent: number | "new", newWord: string): string {
  if (percent === "new") return newWord;
  return percent > 0 ? `+${percent}%` : `${percent}%`;
}

/**
 * How each category changed between two months (spec 009, research R6,
 * R13; AC-9.1, AC-9.3): a row per category with a bar from a zero line in
 * the middle, towards the end edge when it went up and the start edge when
 * it went down, and the change in shekels and percent ("new" when there was
 * nothing before). Up is in the warning colour and down in blue, and the
 * sign is always written, so colour is never the only clue.
 * The numbers are also in a hidden table (AC-3.9).
 */
export function ComparisonBars({ label, rows, labels }: ComparisonBarsProps) {
  const scale = Math.max(1, ...rows.map((row) => Math.abs(row.change)));
  return (
    <div className="flex w-full flex-col gap-2">
      <ul className="flex flex-col divide-y divide-border look:divide-y-0">
        {rows.map((row) => {
          const up = row.change > 0;
          const width = `${((Math.abs(row.change) / scale) * 50).toFixed(2)}%`;
          const content = (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                  {row.label}
                </span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <bdi dir="ltr" className="font-semibold text-foreground">
                    {signedMoney(row.change)}
                  </bdi>
                  <bdi
                    dir="ltr"
                    className={cn(
                      "text-muted-foreground",
                      row.percent === "new" && "font-semibold text-foreground",
                    )}
                  >
                    {percentText(row.percent, labels.new)}
                  </bdi>
                </span>
              </span>
              <span aria-hidden="true" className="relative h-2 w-full">
                <span className="absolute inset-y-0 start-1/2 w-px bg-border" />
                {row.change !== 0 ? (
                  <span
                    data-part={up ? "up" : "down"}
                    className={cn(
                      "absolute inset-y-0",
                      up ? "start-1/2 rounded-e-sm" : "end-1/2 rounded-s-sm",
                    )}
                    style={{
                      width,
                      backgroundColor: chartColor(up ? "warning" : "info"),
                    }}
                  />
                ) : null}
              </span>
            </>
          );
          const rowClass = "flex min-h-11 flex-col justify-center gap-1 px-1 py-2 text-caption";
          return (
            <li key={row.key} data-row={row.key}>
              {row.href ? (
                <a
                  href={row.href}
                  className={cn(
                    rowClass,
                    "rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  )}
                >
                  {content}
                </a>
              ) : (
                <span className={rowClass}>{content}</span>
              )}
            </li>
          );
        })}
      </ul>
      <ChartTable
        caption={label}
        columns={[labels.part, labels.change, labels.percent]}
        rows={rows.map((row) => ({
          label: row.label,
          cells: [
            { text: signedMoney(row.change) },
            { text: percentText(row.percent, labels.new) },
          ],
        }))}
        estimatedLabel={labels.estimated}
      />
    </div>
  );
}
