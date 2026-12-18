import { EventRow, type EventRowProps } from "@/ui";

import { TodaySection } from "./TodaySection";

/** "Coming up" on Today (spec 008, AC-8.3): events in the next 3 days after today. */
export function TodayComingUp({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; row: EventRowProps }[];
}) {
  return (
    <TodaySection id="today-coming-up" title={title}>
      {rows.map(({ id, row }) => (
        <li key={id}>
          <EventRow {...row} />
        </li>
      ))}
    </TodaySection>
  );
}
