import { getTranslations } from "next-intl/server";

import type { TaskSummary } from "@/modules/tasks";
import { SummaryBars, SummaryCard } from "@/ui";

import { weekSummary } from "./tasks";

/** "My tasks"' summary card (spec 012, AC-3.2): what's due this week, by day. */
export async function TasksSummary({
  tasks,
  timeZone,
}: {
  /** What the page lists: the ones waiting for an answer and the accepted ones. */
  tasks: readonly TaskSummary[];
  timeZone: string;
}) {
  const summary = weekSummary(tasks, new Date(), timeZone);
  if (!summary) return null;
  const t = await getTranslations("summary.tasks");
  const letters = [...t("weekLetters")];
  return (
    <SummaryCard
      label={t("dueThisWeek")}
      value={String(summary.count)}
      sentence={t("sentence", { count: summary.count, today: summary.today })}
      bars={
        <SummaryBars
          kind="columns"
          columns={summary.days.map((day, index) => ({ letter: letters[index] ?? "", ...day }))}
        />
      }
    />
  );
}
