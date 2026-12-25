import type { ReactNode } from "react";

import { cn } from "../lib/utils";

/**
 * A section's heading, inside a card or above a list (spec 012, AC-4.1): in
 * the new look a quiet one, so what's under it stands out.
 */
export function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="text-start text-subtitle font-medium text-foreground look:text-body look:text-muted-foreground"
    >
      {children}
    </h2>
  );
}

export type ListSectionProps = {
  /** The section's heading, already translated. Without one it's a plain block. */
  title?: string;
  /** The section's name for screen readers, when it has no heading. */
  label?: string;
  /** The heading's id; the section is named by it. */
  id?: string;
  /** Space under the heading: 8 px (default) or 12. */
  gap?: "sm" | "md";
  /**
   * The rows are cards themselves (`RowList` with `cards`, or a list of
   * `Card`s), so in the new look the heading sits on the page, above them.
   */
  loose?: boolean;
  testId?: string;
  children: ReactNode;
};

/**
 * A list on a screen, with its heading (spec 012, US4). In the new look it's
 * one white card, like `Card`; in today's design it sits on the page as it
 * always did.
 */
export function ListSection({
  title,
  label,
  id,
  gap = "sm",
  loose = false,
  testId,
  children,
}: ListSectionProps) {
  const Element = title || label ? "section" : "div";
  return (
    <Element
      aria-label={title ? undefined : label}
      aria-labelledby={title ? id : undefined}
      data-testid={testId}
      data-slot={loose ? undefined : "card"}
      className={cn(
        "flex flex-col",
        gap === "sm" ? "gap-2" : "gap-3",
        !loose && "look:rounded-xl look:bg-card look:p-4 look:text-card-foreground",
      )}
    >
      {title ? <SectionTitle id={id}>{title}</SectionTitle> : null}
      {children}
    </Element>
  );
}
