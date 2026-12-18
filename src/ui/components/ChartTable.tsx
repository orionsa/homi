import { formatMoney } from "@/lib/format";

/**
 * One cell of a chart's table: an amount in agorot (said to be estimated
 * when it's drawn hatched), some text (a percentage, "new"), or nothing
 * (a month without data).
 */
export type ChartTableCell = { amount: number; estimated?: boolean } | { text: string } | null;

export type ChartTableRow = {
  /** The row's name: a category, a month, a part. */
  label: string;
  cells: readonly ChartTableCell[];
};

export type ChartTableProps = {
  /** What the chart shows, said first ("Expenses by category"). */
  caption: string;
  /** The headers: first the rows' names' column, then one per cell. */
  columns: readonly string[];
  rows: readonly ChartTableRow[];
  /** Said after an estimated amount ("estimated"), already translated. */
  estimatedLabel: string;
  /** Said for an empty cell ("No data"), already translated. */
  emptyLabel?: string;
};

/**
 * The numbers under a chart as a table that's visually hidden (spec 009,
 * research R6; AC-3.9): screen readers read it, and so can anyone who
 * can't tell the chart's colours apart. Every chart draws one with the same
 * numbers it draws. Amounts keep their own direction (₪ before the number
 * in both languages).
 */
export function ChartTable({
  caption,
  columns,
  rows,
  estimatedLabel,
  emptyLabel = "—",
}: ChartTableProps) {
  // The wrapper is what's hidden: a table ignores the 1px width of
  // `sr-only` and grows to fit its text, which would widen the page.
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th key={index} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, cellIndex) => (
                <td key={cellIndex}>
                  <Cell cell={cell} estimatedLabel={estimatedLabel} emptyLabel={emptyLabel} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  cell,
  estimatedLabel,
  emptyLabel,
}: {
  cell: ChartTableCell;
  estimatedLabel: string;
  emptyLabel: string;
}) {
  if (cell === null) return <>{emptyLabel}</>;
  if ("text" in cell) return <>{cell.text}</>;
  return (
    <>
      <bdi dir="ltr">{formatMoney(cell.amount)}</bdi>
      {cell.estimated ? ` (${estimatedLabel})` : null}
    </>
  );
}
