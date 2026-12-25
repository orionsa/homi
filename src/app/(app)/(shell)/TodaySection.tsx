import type { ReactNode } from "react";

import { ListSection, RowList } from "@/ui";

/**
 * One of Today's sections (spec 008, AC-8.8): a heading and its rows. The
 * page leaves out a section with nothing in it (AC-8.7). In the new look
 * (spec 012) it's one card, or with `rows="cards"` a card per row: those with
 * a solid button, at most one to a card (AC-4.1), and lists already drawn as
 * cards (`"loose"`).
 */
export function TodaySection({
  id,
  title,
  rows = "list",
  children,
}: {
  /** The heading's id, also the section's test id ("today-waiting"…). */
  id: string;
  title: string;
  rows?: "list" | "cards" | "loose";
  children: ReactNode;
}) {
  return (
    <ListSection title={title} id={id} testId={id} loose={rows !== "list"}>
      <RowList label={title} lines={rows === "cards" ? "under" : "gap"} cards={rows === "cards"}>
        {children}
      </RowList>
    </ListSection>
  );
}
