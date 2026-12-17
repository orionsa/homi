import { TaskRow, type TaskRowProps } from "@/ui";

import type { PeopleNames } from "./tasks/TaskError";
import { TakeButton } from "./tasks/TakeButton";
import { TodaySection } from "./TodaySection";

/** Open-pool tasks due within 2 days on Today (spec 008, AC-8.4), with "I'll take it" as in the open pool. */
export function TodayOpenPool({
  title,
  rows,
  people,
}: {
  title: string;
  rows: { id: string; row: TaskRowProps }[];
  people: PeopleNames;
}) {
  return (
    <TodaySection id="today-open-pool" title={title}>
      {rows.map(({ id, row }) => (
        <li key={id} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <TaskRow {...row} />
          </div>
          <TakeButton taskId={id} people={people} />
        </li>
      ))}
    </TodaySection>
  );
}
