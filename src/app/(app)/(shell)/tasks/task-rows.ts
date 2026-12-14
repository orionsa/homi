import "server-only";

import { getTranslations } from "next-intl/server";

import { formatDay } from "@/lib/format";
import { photoUrl } from "@/lib/photos/paths";
import type { HouseMember } from "@/modules/identity";
import type { TaskPerson, TaskSummary } from "@/modules/tasks";
import { isMemberColor, memberLabels, type TaskRowMark, type TaskRowProps } from "@/ui";

/**
 * Turns the tasks module's rows into TaskRow's props (spec 007, AC-4.4):
 * when it's due, who has it (their first name next to their avatar, as in
 * money, spec 006 AC-4.1) or "Open", who it's for, and its marks.
 */
export async function taskRowMaker(members: readonly HouseMember[]) {
  const t = await getTranslations("tasks");
  const labels = memberLabels(members);
  const nameOf = (person: TaskPerson) =>
    person.former ? t("page.formerMember", { name: person.name }) : person.name;
  const labelOf = (person: TaskPerson) =>
    person.former ? nameOf(person) : (labels.get(person.id) ?? person.name);

  return (task: TaskSummary): TaskRowProps => {
    const marks: TaskRowMark[] = [];
    if (task.overdue) marks.push({ label: t("row.overdue"), tone: "warning" });
    if (task.status === "cancelled") marks.push({ label: t("row.cancelled"), tone: "neutral" });
    return {
      title: task.title,
      type: task.type,
      typeLabel: t(`type.${task.type}`),
      when: task.dueOn ? formatDay(task.dueOn) : undefined,
      assignee: task.assignee
        ? {
            name: task.assignee.name,
            label: labelOf(task.assignee),
            color: isMemberColor(task.assignee.color) ? task.assignee.color : 1,
            photoUrl: photoUrl(task.assignee.photoPath),
          }
        : undefined,
      // A finished task that nobody had isn't "Open".
      openLabel:
        task.status === "done" || task.status === "cancelled" ? t("row.nobody") : t("row.open"),
      forWhom:
        task.forWhom.length > 0
          ? t("row.forWhom", { names: task.forWhom.map(labelOf).join(", ") })
          : undefined,
      marks,
      faded: task.status === "done",
      href: `/tasks/${task.id}`,
    };
  };
}
