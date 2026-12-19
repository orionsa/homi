import { formatMoney } from "@/lib/format";

import { chartColor, sharesOf, type ChartColor } from "./chart-parts";
import { ChartTable } from "./ChartTable";

export type ShareBarPart = {
  /** The part's name ("Must"), already translated. */
  label: string;
  /** In agorot. */
  amount: number;
  /** Its colour; the first part is green and the second red unless told. */
  color?: ChartColor;
};

export type ShareBarProps = {
  /** What the bar splits ("Must and nice-to-have"): the hidden table's caption. */
  label: string;
  parts: readonly [ShareBarPart, ShareBarPart];
  /** The hidden table's headers and "estimated", already translated. */
  labels: { part: string; amount: string; share: string; estimated: string };
};

// Must in green, nice-to-have in red (the product owner, 2026-12-19).
const DEFAULT_COLORS: readonly [ChartColor, ChartColor] = ["success", "danger"];

/**
 * One bar split in two (spec 009, research R6; AC-3.4): must and
 * nice-to-have. Under the bar, each part's name, amount and share in words.
 * The first part starts at the start edge (the right in Hebrew). The same
 * numbers are in a hidden table (AC-3.9), which screen readers read instead
 * of the drawn legend.
 */
export function ShareBar({ label, parts, labels }: ShareBarProps) {
  const shares = sharesOf(parts.map((part) => part.amount));
  const colors = parts.map((part, index) => chartColor(part.color ?? DEFAULT_COLORS[index]!));
  return (
    <div className="flex w-full flex-col gap-2">
      <div aria-hidden="true" className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
        {parts.map((part, index) =>
          shares[index]! > 0 ? (
            <div
              key={index}
              data-part={index}
              className="h-full"
              style={{ width: `${shares[index]}%`, backgroundColor: colors[index] }}
            />
          ) : null,
        )}
      </div>
      <ul aria-hidden="true" className="flex flex-wrap justify-between gap-x-4 gap-y-1">
        {parts.map((part, index) => (
          <li key={index} className="flex items-center gap-2 text-caption">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: colors[index] }}
            />
            <span className="text-muted-foreground">{part.label}</span>
            <bdi dir="ltr" className="font-semibold text-foreground">
              {formatMoney(part.amount)}
            </bdi>
            <span className="text-muted-foreground">{shares[index]}%</span>
          </li>
        ))}
      </ul>
      <ChartTable
        caption={label}
        columns={[labels.part, labels.amount, labels.share]}
        rows={parts.map((part, index) => ({
          label: part.label,
          cells: [{ amount: part.amount }, { text: `${shares[index]}%` }],
        }))}
        estimatedLabel={labels.estimated}
      />
    </div>
  );
}
