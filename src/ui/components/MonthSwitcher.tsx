import { formatMonth } from "@/lib/format";
import { addMonths, type Month } from "@/lib/months";

import { PeriodSwitcher } from "./PeriodSwitcher";

export type MonthSwitcherProps = {
  /** The month shown, "YYYY-MM". */
  month: Month;
  /** The person's language ("he", "en"), for the month's name. */
  locale: string;
  /** The address of another month's page, for example `/money?month=2027-04`. */
  hrefFor: (month: Month) => string;
  /** What the switcher is, for screen readers ("Month"). */
  label: string;
  /** The previous-month link's name for screen readers ("Previous month"). */
  previousLabel: string;
  /** The next-month link's name for screen readers ("Next month"). */
  nextLabel: string;
};

/**
 * Previous month, the month's name, next month (spec 003, research R15): a
 * `PeriodSwitcher` for months, with the month's name in the person's
 * language.
 */
export function MonthSwitcher({
  month,
  locale,
  hrefFor,
  label,
  previousLabel,
  nextLabel,
}: MonthSwitcherProps) {
  return (
    <PeriodSwitcher
      title={formatMonth(month, locale)}
      previousHref={hrefFor(addMonths(month, -1))}
      nextHref={hrefFor(addMonths(month, 1))}
      label={label}
      previousLabel={previousLabel}
      nextLabel={nextLabel}
    />
  );
}
