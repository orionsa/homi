import Link from "next/link";

import { formatMonth } from "@/lib/format";
import { addMonths, type Month } from "@/lib/months";

import { ChevronLeft, ChevronRight, IconGlyph } from "../icons";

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

const arrowLink =
  "flex size-11 shrink-0 items-center [&>svg]:size-5 justify-center rounded-full text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Previous month, the month's name, next month (spec 003, research R15). The
 * arrows are links, so the month is in the page's address: it can be shared,
 * reloaded and reached with the browser's back button. The arrows point the
 * way the language reads: previous towards the line's start. The month's
 * name is announced when it changes.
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
    <nav aria-label={label} className="flex w-full items-center justify-between gap-2">
      <Link href={hrefFor(addMonths(month, -1))} aria-label={previousLabel} className={arrowLink}>
        <IconGlyph icon={ChevronLeft} />
      </Link>
      <p aria-live="polite" className="min-w-0 text-center text-subtitle font-medium">
        {formatMonth(month, locale)}
      </p>
      <Link href={hrefFor(addMonths(month, 1))} aria-label={nextLabel} className={arrowLink}>
        <IconGlyph icon={ChevronRight} />
      </Link>
    </nav>
  );
}
