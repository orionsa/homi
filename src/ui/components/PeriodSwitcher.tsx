import Link from "next/link";

import { ChevronLeft, ChevronRight, IconGlyph } from "../icons";

export type PeriodSwitcherProps = {
  /** The period shown, already formatted: "December 2026", "13–19 December 2026". */
  title: string;
  /** The previous and next period's pages. */
  previousHref: string;
  nextHref: string;
  /** What the switcher is, for screen readers ("Month", "Week"). */
  label: string;
  /** The arrows' names for screen readers ("Previous month", "Next week"). */
  previousLabel: string;
  nextLabel: string;
};

const arrowLink =
  "flex size-11 shrink-0 items-center [&>svg]:size-5 justify-center rounded-full text-foreground hover:bg-muted look:bg-card look:hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Previous, the period's name, next: a month in money, a week or a month on
 * the calendar (spec 003, research R15; spec 007, AC-5.1). The arrows are
 * links, so the period is in the page's address: it can be shared, reloaded
 * and reached with the browser's back button. The arrows point the way the
 * language reads: previous towards the line's start. The name is announced
 * when it changes.
 */
export function PeriodSwitcher({
  title,
  previousHref,
  nextHref,
  label,
  previousLabel,
  nextLabel,
}: PeriodSwitcherProps) {
  return (
    <nav aria-label={label} className="flex w-full items-center justify-between gap-2">
      <Link href={previousHref} aria-label={previousLabel} className={arrowLink}>
        <IconGlyph icon={ChevronLeft} />
      </Link>
      <p aria-live="polite" className="min-w-0 text-center text-subtitle font-medium">
        {title}
      </p>
      <Link href={nextHref} aria-label={nextLabel} className={arrowLink}>
        <IconGlyph icon={ChevronRight} />
      </Link>
    </nav>
  );
}
