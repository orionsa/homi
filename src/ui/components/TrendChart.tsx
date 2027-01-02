import { formatMoney } from "@/lib/format";

import { hatchBackground } from "../hatch";
import { cn } from "../lib/utils";
import { chartColor, type ChartColor } from "./chart-parts";
import { ChartTable, type ChartTableRow } from "./ChartTable";

/** A month's income and expenses (amounts in agorot). */
export type TrendTotals = {
  income: number;
  /** All expenses, the estimated part included. */
  expenses: number;
  /** The part of `expenses` that isn't real yet, drawn hatched on top. */
  notYetReal: number;
  /** Income minus expenses: drawn as a marker. */
  left: number;
};

/** One category's or tag's amount in a month (single series). */
export type TrendValue = {
  /** In agorot, the estimated part included. */
  amount: number;
  /** The part of `amount` that isn't real yet, drawn hatched on top. */
  estimate?: number;
};

type MonthBase = {
  /** Unique among the months ("2027-03"). */
  key: string;
  /** Under its column ("Mar"), already translated. */
  label: string;
  /** Its full name for the hidden table and the link ("March 2027"). */
  fullLabel: string;
  /** Where its column leads; no link without it. */
  href?: string;
};

export type TrendMonth = MonthBase & {
  /** Null: no data that month (before the house's first data), drawn as a gap. */
  totals: TrendTotals | null;
};

export type TrendSeriesMonth = MonthBase & {
  /** Null: no data that month, drawn as a gap. */
  value: TrendValue | null;
  /** The reference line that month (the budget that applied); null for none. */
  reference?: number | null;
};

type CommonProps = {
  /** What the chart shows ("The last 12 months"): the hidden table's caption. */
  label: string;
  /** Said after an estimated amount ("estimated") and for an empty month ("No data"). */
  estimatedLabel: string;
  emptyLabel: string;
  /** The hidden table's first header ("Month"). */
  monthHeader: string;
};

export type TrendChartProps =
  | (CommonProps & {
      /** Income and expenses side by side each month, what's left as a marker. */
      mode?: "income-expenses";
      /** Oldest first. */
      months: readonly TrendMonth[];
      /** The series' names, for the legend and the hidden table. */
      labels: { income: string; expenses: string; estimate: string; left: string };
    })
  | (CommonProps & {
      /** One amount per month, with an optional reference line that can step. */
      mode: "single";
      /** Oldest first. */
      months: readonly TrendSeriesMonth[];
      color?: ChartColor;
      /**
       * The series' and the line's names ("Food out", "Budget"), and the word
       * shown on a column above its line ("Over budget").
       */
      labels: { value: string; estimate: string; reference?: string; over?: string };
    });

const INCOME = chartColor("info");
const EXPENSES = chartColor("accent");

/**
 * Columns month by month (spec 009, research R6, R14; AC-3.5, AC-3.6). The
 * months follow the reading direction: oldest at the start, so on the right
 * in Hebrew. A month without data is a gap, never a ₪0 column.
 *
 * - **Income and expenses** (the dashboard and the year): two columns a
 *   month, the expenses' estimated part hatched on top, and what's left as a
 *   marker (in the danger colour, at the bottom, when below zero). The
 *   legend under the chart gives the last month's amounts.
 * - **Single** (a category's or a tag's months): one column a month, an
 *   optional reference line that steps from month to month (the budget that
 *   applied), and the word `labels.over` on a column above its line.
 *
 * Each month's column is a link when it has one. The drawing is hidden from
 * screen readers; the hidden table says every number (AC-3.9).
 */
export function TrendChart(props: TrendChartProps) {
  const single = props.mode === "single";
  const scale = Math.max(
    1,
    ...(single
      ? props.months.flatMap((month) => [month.value?.amount ?? 0, month.reference ?? 0])
      : props.months.flatMap((month) => [month.totals?.income ?? 0, month.totals?.expenses ?? 0])),
  );

  return (
    <div className="flex w-full flex-col gap-2">
      <ol
        className={cn(
          "flex h-44 w-full items-stretch gap-0.5",
          single && props.labels.over ? "pt-24" : "",
        )}
      >
        {props.months.map((month) => {
          const empty = single
            ? (month as TrendSeriesMonth).value === null
            : (month as TrendMonth).totals === null;
          const drawing = single ? (
            <SingleColumn
              month={month as TrendSeriesMonth}
              scale={scale}
              color={chartColor(props.color ?? "accent")}
              overWord={props.labels.over}
            />
          ) : (
            <PairColumns month={month as TrendMonth} scale={scale} />
          );
          const body = (
            <>
              <span
                aria-hidden="true"
                className="relative flex w-full flex-1 items-end justify-center gap-px border-b border-border"
              >
                {drawing}
              </span>
              <span
                aria-hidden="true"
                className="truncate text-center text-caption text-muted-foreground"
              >
                {month.label}
              </span>
            </>
          );
          const cellClass = "flex h-full min-w-0 flex-1 flex-col gap-1";
          return (
            <li
              key={month.key}
              data-month={month.key}
              data-empty={empty}
              className="flex min-w-0 flex-1"
            >
              {month.href ? (
                <a
                  href={month.href}
                  aria-label={month.fullLabel}
                  // Not the rows' `hover`: red ("Over budget") isn't readable on it in dark.
                  className={cn(
                    cellClass,
                    "rounded-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  )}
                >
                  {body}
                </a>
              ) : (
                <span className={cellClass}>{body}</span>
              )}
            </li>
          );
        })}
      </ol>
      {single ? <SingleLegend {...props} /> : <PairLegend {...props} />}
      <ChartTable
        caption={props.label}
        columns={
          single
            ? [
                props.monthHeader,
                props.labels.value,
                props.labels.estimate,
                ...(props.labels.reference ? [props.labels.reference] : []),
              ]
            : [
                props.monthHeader,
                props.labels.income,
                props.labels.expenses,
                props.labels.estimate,
                props.labels.left,
              ]
        }
        rows={single ? singleRows(props) : pairRows(props)}
        estimatedLabel={props.estimatedLabel}
        emptyLabel={props.emptyLabel}
      />
    </div>
  );
}

function height(amount: number, scale: number): string {
  return `${((Math.max(0, amount) / scale) * 100).toFixed(2)}%`;
}

/** Income, then expenses with its hatched part on top, and the marker for what's left. */
function PairColumns({ month, scale }: { month: TrendMonth; scale: number }) {
  if (month.totals === null) return null;
  const { income, expenses, notYetReal, left } = month.totals;
  const estimate = Math.min(Math.max(0, notYetReal), Math.max(0, expenses));
  return (
    <>
      <span
        data-part="income"
        className="w-1/3 max-w-3 rounded-t-sm look:rounded-t-md"
        style={{ height: height(income, scale), backgroundColor: INCOME }}
      />
      <span className="flex h-full w-1/3 max-w-3 flex-col justify-end">
        {estimate > 0 ? (
          <span
            data-part="estimate"
            className="w-full rounded-t-sm look:rounded-t-md"
            style={{ height: height(estimate, scale), ...hatchBackground(EXPENSES) }}
          />
        ) : null}
        <span
          data-part="expenses"
          className={cn("w-full", estimate > 0 ? "" : "rounded-t-sm look:rounded-t-md")}
          style={{ height: height(expenses - estimate, scale), backgroundColor: EXPENSES }}
        />
      </span>
      <span
        data-part="left"
        data-negative={left < 0}
        className="absolute inset-x-1 h-0.5 rounded-full"
        style={{
          bottom: height(left, scale),
          backgroundColor: left < 0 ? chartColor("danger") : "var(--foreground)",
        }}
      />
    </>
  );
}

/** One column, its hatched part on top, the reference line, and the word when above it. */
function SingleColumn({
  month,
  scale,
  color,
  overWord,
}: {
  month: TrendSeriesMonth;
  scale: number;
  color: string;
  overWord: string | undefined;
}) {
  const reference = month.reference ?? null;
  const over = month.value !== null && reference !== null && month.value.amount > reference;
  const estimate = month.value
    ? Math.min(Math.max(0, month.value.estimate ?? 0), Math.max(0, month.value.amount))
    : 0;
  return (
    <>
      {month.value !== null ? (
        <span
          className="flex w-2/3 max-w-6 shrink-0 flex-col"
          style={{ height: height(month.value.amount, scale) }}
        >
          {estimate > 0 ? (
            <span
              data-part="estimate"
              className="w-full rounded-t-sm look:rounded-t-md"
              style={{
                height: `${((estimate / month.value.amount) * 100).toFixed(2)}%`,
                ...hatchBackground(color),
              }}
            />
          ) : null}
          <span
            data-part="value"
            className={cn("w-full flex-1", estimate > 0 ? "" : "rounded-t-sm look:rounded-t-md")}
            style={{ backgroundColor: color }}
          />
        </span>
      ) : null}
      {month.value !== null && over && overWord ? (
        // Just above the column, written upwards; a tall column's word rises
        // into the space above the chart (the list's top padding).
        <span
          data-part="over"
          className="absolute inset-x-0 flex justify-center pb-1"
          style={{ bottom: height(month.value.amount, scale) }}
        >
          <span className="h-max rotate-180 text-caption font-semibold whitespace-nowrap text-danger [writing-mode:vertical-rl]">
            {overWord}
          </span>
        </span>
      ) : null}
      {reference !== null ? (
        <span
          data-part="reference"
          className="absolute inset-x-0 border-t-2 border-dashed border-foreground"
          style={{ bottom: height(reference, scale) }}
        />
      ) : null}
    </>
  );
}

/** The series' colours, and the last month's amounts. */
function PairLegend(props: Extract<TrendChartProps, { months: readonly TrendMonth[] }>) {
  const last = props.months.at(-1)?.totals ?? null;
  const items = [
    { swatch: { backgroundColor: INCOME }, name: props.labels.income, amount: last?.income },
    { swatch: { backgroundColor: EXPENSES }, name: props.labels.expenses, amount: last?.expenses },
    {
      swatch: hatchBackground(EXPENSES),
      name: props.labels.estimate,
      amount: last && last.notYetReal > 0 ? last.notYetReal : undefined,
    },
    {
      swatch: { backgroundColor: "var(--foreground)" },
      name: props.labels.left,
      amount: last?.left,
      line: true,
    },
  ];
  return (
    <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-1.5">
          <span
            className={cn("shrink-0", item.line ? "h-0.5 w-3" : "size-2.5 rounded-sm")}
            style={item.swatch}
          />
          <span className="text-muted-foreground">{item.name}</span>
          {item.amount !== undefined ? (
            <bdi
              dir="ltr"
              className={cn("font-semibold", item.amount < 0 ? "text-danger" : "text-foreground")}
            >
              {formatMoney(item.amount)}
            </bdi>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The series' colour, the hatch and the reference line. */
function SingleLegend(props: Extract<TrendChartProps, { mode: "single" }>) {
  const color = chartColor(props.color ?? "accent");
  const hasEstimate = props.months.some((month) => (month.value?.estimate ?? 0) > 0);
  const hasReference = props.months.some((month) => (month.reference ?? null) !== null);
  return (
    <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
        <span className="text-muted-foreground">{props.labels.value}</span>
      </li>
      {hasEstimate ? (
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-sm" style={hatchBackground(color)} />
          <span className="text-muted-foreground">{props.labels.estimate}</span>
        </li>
      ) : null}
      {hasReference && props.labels.reference ? (
        <li className="flex items-center gap-1.5">
          <span className="w-3 shrink-0 border-t-2 border-dashed border-foreground" />
          <span className="text-muted-foreground">{props.labels.reference}</span>
        </li>
      ) : null}
    </ul>
  );
}

function pairRows(
  props: Extract<TrendChartProps, { months: readonly TrendMonth[] }>,
): ChartTableRow[] {
  return props.months.map((month) => ({
    label: month.fullLabel,
    cells: month.totals
      ? [
          { amount: month.totals.income },
          { amount: month.totals.expenses },
          month.totals.notYetReal > 0
            ? { amount: month.totals.notYetReal, estimated: true }
            : { amount: 0 },
          { amount: month.totals.left },
        ]
      : [null, null, null, null],
  }));
}

function singleRows(props: Extract<TrendChartProps, { mode: "single" }>): ChartTableRow[] {
  const withReference = Boolean(props.labels.reference);
  return props.months.map((month) => {
    const reference = month.reference ?? null;
    const over =
      month.value !== null &&
      reference !== null &&
      month.value.amount > reference &&
      props.labels.over;
    return {
      label: over ? `${month.fullLabel} (${props.labels.over})` : month.fullLabel,
      cells: [
        month.value ? { amount: month.value.amount } : null,
        month.value
          ? (month.value.estimate ?? 0) > 0
            ? { amount: month.value.estimate!, estimated: true }
            : { amount: 0 }
          : null,
        ...(withReference ? [reference === null ? { text: "—" } : { amount: reference }] : []),
      ],
    };
  });
}
