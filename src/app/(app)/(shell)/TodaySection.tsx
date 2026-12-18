import type { ReactNode } from "react";

import { Text } from "@/ui";

/**
 * One of Today's sections (spec 008, AC-8.8): a heading and its rows. The
 * page leaves out a section with nothing in it (AC-8.7).
 */
export function TodaySection({
  id,
  title,
  children,
}: {
  /** The heading's id, also the section's test id ("today-waiting"…). */
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby={id} data-testid={id}>
      <Text variant="subtitle" as="h2" id={id}>
        {title}
      </Text>
      <ul className="flex flex-col gap-2" aria-label={title}>
        {children}
      </ul>
    </section>
  );
}
