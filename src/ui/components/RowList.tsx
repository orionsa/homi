import type { ReactNode } from "react";

import { cn } from "../lib/utils";

export type RowListProps = {
  /** The rows: one `<li>` each. */
  children: ReactNode;
  /**
   * What today's design has between the rows: a line (default), nothing
   * (`false`), 4 or 8 px of space (`"tight"`, `"gap"`), or a line under every row with 8 px
   * around it (`"under"`). The new look never draws lines.
   */
  lines?: boolean | "tight" | "gap" | "under";
  /** In the new look each row is a card of its own, for rows with buttons (AC-4.1). */
  cards?: boolean;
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
  cards = false,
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
        lines === true && "divide-y divide-border look:divide-y-0",
        lines === "tight" && "gap-1",
        lines === "gap" && "gap-2",
        lines === "under" &&
          "gap-2 *:border-b *:border-border *:pb-2 look:*:border-b-0 look:*:pb-0",
        cards && "look:*:rounded-xl look:*:bg-card look:*:p-4",
      )}
    >
      {children}
    </Element>
  );
}
