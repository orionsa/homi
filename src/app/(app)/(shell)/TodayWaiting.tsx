import type { TaskRowProps } from "@/ui";
import { TaskRow } from "@/ui";

import { AnswerButtons } from "./tasks/AnswerButtons";
import type { PeopleNames } from "./tasks/TaskError";
import { TodaySection } from "./TodaySection";

/** "Waiting for my answer" on Today (spec 008, AC-8.1): first, with Accept and Decline, as in Tasks. */
export function TodayWaiting({
  title,
  rows,
  people,
}: {
  title: string;
  rows: { id: string; row: TaskRowProps }[];
  people: PeopleNames;
}) {
  return (
    <TodaySection id="today-waiting" title={title}>
      {rows.map(({ id, row }) => (
        <li key={id} className="flex flex-col gap-1 border-b border-border pb-2">
          <TaskRow {...row} />
          <AnswerButtons taskId={id} people={people} />
        </li>
      ))}
    </TodaySection>
  );
}
