/**
 * The money month's address (spec 003, `/money?month=YYYY-MM`; spec 009,
 * `&compare=year`): the month, the expense list's category filter and what
 * "Compared with" compares with. Moving to another month keeps the filter
 * and the comparison (the product owner, 2026-12-19); only "All" clears the
 * filter.
 */
export type MonthView = {
  month: string;
  /** The expense list's category filter, or null for every category. */
  category: string | null;
  compare: "month" | "year";
};

/** The address of `view` with `change` applied, and an optional `#part` to scroll to. */
export function monthViewHref(
  view: MonthView,
  change: Partial<MonthView> = {},
  part?: string,
): string {
  const next = { ...view, ...change };
  const query = new URLSearchParams({ month: next.month });
  if (next.category) query.set("category", next.category);
  if (next.compare === "year") query.set("compare", "year");
  return `/money?${query.toString()}${part ? `#${part}` : ""}`;
}
