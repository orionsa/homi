import { EventRow, TaskRow, type EventRowProps, type TaskRowProps } from "@/ui";

import { TodaySection } from "./TodaySection";

export type TodayRow =
  | { kind: "task"; id: string; row: TaskRowProps }
  | { kind: "event"; id: string; row: EventRowProps };

/**
 * "Today" (spec 008, AC-8.2): today's appointments and timed events by time,
 * all-day and multi-day events, to-dos due today, and the person's own
 * overdue to-dos marked "Overdue", each opening its task or event.
 */
export function TodayItems({ title, rows }: { title: string; rows: TodayRow[] }) {
  return (
    <TodaySection id="today-items" title={title}>
      {rows.map((each) => (
        <li key={`${each.kind}-${each.id}`}>
          {each.kind === "task" ? <TaskRow {...each.row} /> : <EventRow {...each.row} />}
        </li>
      ))}
    </TodaySection>
  );
}
