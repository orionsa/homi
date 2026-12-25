import { formatMoney } from "@/lib/format";

import { cn } from "../lib/utils";
import { Chip } from "./Chip";

export type SummaryTilesProps = {
  /** The month's income, in agorot. */
  income: number;
  /**
   * The month's expenses, in agorot, including what's estimated or expected.
   * Without them (a `SummaryCard` above has them, spec 012), the other two
   * tiles sit side by side.
   */
  expenses?: number;
  /** Income minus expenses, in agorot; below zero when more went out than came in. */
  left: number;
  /** The three tiles' names, already translated. */
  labels: { income: string; expenses: string; left: string };
  /** Under the expenses: how much of it is estimated or expected ("₪420.00 of it estimated or expected"). */
  expensesNote?: string;
  /** A mark for a month that includes estimates ("Includes estimates"). */
  estimatesMark?: string;
};

/**
 * The month at a glance (spec 003, research R15; AC-2.1, AC-2.3): income and
 * expenses side by side, and what's left below them, larger. Amounts keep
 * their own direction and their sign: when more went out than came in, what's
 * left shows "-₪…" in the danger colour.
 */
export function SummaryTiles({
  income,
  expenses,
  left,
  labels,
  expensesNote,
  estimatesMark,
}: SummaryTilesProps) {
  return (
    <div className="flex w-full flex-col gap-2">
      <dl className="grid grid-cols-2 gap-2">
        <Tile label={labels.income} amount={income} />
        {expenses === undefined ? null : (
          <Tile label={labels.expenses} amount={expenses} note={expensesNote} />
        )}
        <Tile label={labels.left} amount={left} large={expenses !== undefined} />
      </dl>
      {estimatesMark ? (
        <span className="flex">
          <Chip tone="estimate">{estimatesMark}</Chip>
        </span>
      ) : null}
    </div>
  );
}

function Tile({
  label,
  amount,
  note,
  large = false,
}: {
  label: string;
  amount: number;
  note?: string;
  large?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card p-3 text-start look:rounded-xl look:border-0 look:p-4",
        large && "col-span-2",
      )}
    >
      <dt className="text-label text-muted-foreground">{label}</dt>
      <dd className="flex flex-col items-start gap-1">
        <bdi
          dir="ltr"
          className={cn(
            "max-w-full font-semibold [overflow-wrap:anywhere]",
            large ? "text-title" : "text-subtitle",
            amount < 0 ? "text-danger" : "text-foreground",
          )}
        >
          {formatMoney(amount)}
        </bdi>
        {note ? <span className="text-caption text-muted-foreground">{note}</span> : null}
      </dd>
    </div>
  );
}
