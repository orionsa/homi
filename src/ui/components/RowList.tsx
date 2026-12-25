import type { ReactNode } from "react";

import { cn } from "../lib/utils";

export type RowListProps = {
  /** The rows: one `<li>` each. */
  children: ReactNode;
  /**
   * Draws a line between the rows in today's design (default). Off for a list
   * whose rows have no lines there. The new look never draws lines.
   */
  lines?: boolean;
  /** `ol` when the order means something. */
  as?: "ul" | "ol";
  /** The list's name for screen readers, when no heading names it. */
  label?: string;
  /** The id of the heading that names it. */
  labelledBy?: string;
};

/**
 * A list of rows (spec 012, AC-4.2; contracts/ui-components.md): TaskRow,
 * MoneyRow and the like. What's between two rows is drawn here, not by the
 * screens: a line in today's design, 12 px of space in the new look.
 */
export function RowList({
  children,
  lines = true,
  as: Element = "ul",
  label,
  labelledBy,
}: RowListProps) {
  return (
    <Element
      aria-label={label}
      aria-labelledby={labelledBy}
      className={cn(
        "flex w-full flex-col look:gap-3",
        lines && "divide-y divide-border look:divide-y-0",
      )}
    >
      {children}
    </Element>
  );
}
