import type { ReactNode } from "react";

import { cn } from "../lib/utils";

/**
 * The look's own colour as a panel (spec 012, AC-3.9): 28 px corners, and
 * everything inside takes its colours from it (`on-hero`, tokens.css). Holds a
 * `PeriodSwitcher` or an `AmountInput`, which look and work as they do
 * elsewhere, and is what `SummaryCard` is drawn on. In today's design it's an
 * ordinary block with no colour.
 */
export function HeroPanel({ children }: { children: ReactNode }) {
  return (
    <div data-testid="hero-panel" className={cn("w-full min-w-0 look:p-4", heroPanelClass)}>
      {children}
    </div>
  );
}

/** The panel's colour and corners, shared with `SummaryCard`. */
export const heroPanelClass = "on-hero look:rounded-xl look:bg-hero";
