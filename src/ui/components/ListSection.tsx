import type { ReactNode } from "react";

import { cn } from "../lib/utils";

/**
 * A section's heading, inside a card or above a list (spec 012, AC-4.1): in
 * the new look a quiet one, so what's under it stands out. A card that explains
 * a setting in quiet text (House settings, Profile, Members, guided setup) keeps
 * a strong heading, `<Text variant="subtitle" as="h2">`, so the two differ.
 */
export function SectionTitle({
  id,
  size = "subtitle",
  children,
}: {
  id?: string;
  /** Its size in today's design: a section's heading, or a small quiet one for a group of rows. */
  size?: "subtitle" | "label";
  children: ReactNode;
}) {
  return (
    <h2
      id={id}
      className={cn(
        "text-start font-medium look:text-body look:text-muted-foreground",
        size === "subtitle" ? "text-subtitle text-foreground" : "text-label text-muted-foreground",
      )}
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
  /** The heading's id; the section is named by it. A heading of your own, among the children, has it too. */
  id?: string;
  /** The heading's size in today's design (`SectionTitle`). */
  titleSize?: "subtitle" | "label";
  /** Space under the heading: 4 px, 8 (default) or 12. */
  gap?: "xs" | "sm" | "md";
  /** In today's design, a line above it. */
  lineAbove?: boolean;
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
  titleSize,
  gap = "sm",
  lineAbove = false,
  loose = false,
  testId,
  children,
}: ListSectionProps) {
  const Element = title || label || id ? "section" : "div";
  return (
    <Element
      aria-label={title ? undefined : label}
      aria-labelledby={title || !label ? id : undefined}
      data-testid={testId}
      data-slot={loose ? undefined : "card"}
      className={cn(
        "flex flex-col",
        gap === "xs" && "gap-1 look:gap-2",
        gap === "sm" && "gap-2",
        gap === "md" && "gap-3",
        lineAbove && "border-t pt-4 look:border-t-0",
        !loose && "look:rounded-xl look:bg-card look:p-4 look:text-card-foreground",
      )}
    >
      {title ? (
        <SectionTitle id={id} size={titleSize}>
          {title}
        </SectionTitle>
      ) : null}
      {children}
    </Element>
  );
}
