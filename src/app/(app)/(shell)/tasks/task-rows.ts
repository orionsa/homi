import "server-only";

import { getTranslations } from "next-intl/server";

import { photoUrl } from "@/lib/photos/paths";
import type { HouseMember } from "@/modules/identity";
import type { TaskPerson, TaskSummary } from "@/modules/tasks";
import { isMemberColor, memberLabels, type TaskRowMark, type TaskRowProps } from "@/ui";

import { renewalTitle } from "./renewal-title";
import { taskWhen } from "./task-when";

/**
 * Turns the tasks module's rows into TaskRow's props (spec 007, AC-4.4):
 * when it's due, who has it (their first name next to their avatar, as in
 * money, spec 006 AC-4.1) or "Open", who it's for, its event (AC-6.3), and its marks: "Overdue",
 * "Waiting for <name>", "Declined by <name>" with the reason, "Cancelled".
 */
export async function taskRowMaker(members: readonly HouseMember[], timeZone: string) {
  const t = await getTranslations("tasks");
  const renewalWords = await getTranslations("tasks.renewal");
  const labels = memberLabels(members);
  const nameOf = (person: TaskPerson) =>
    person.former ? t("page.formerMember", { name: person.name }) : person.name;
  const labelOf = (person: TaskPerson) =>
    person.former ? nameOf(person) : (labels.get(person.id) ?? person.name);

  return (task: TaskSummary): TaskRowProps => {
    const marks: TaskRowMark[] = [];
    if (task.overdue) marks.push({ label: t("row.overdue"), tone: "warning" });
    // AC-2.1, AC-2.7: whom it waits for.
    if (task.status === "waiting" && task.assignee) {
      marks.push({ label: t("row.waitingFor", { name: labelOf(task.assignee) }), tone: "info" });
    }
    // AC-2.5: the last decline, with its reason, until someone takes or assigns it.
    if (task.status === "open" && task.declined) {
      const name = task.declined.by ? labelOf(task.declined.by) : t("changed.someone");
      marks.push({
        label: task.declined.reason
          ? t("row.declinedWithReason", { name, reason: task.declined.reason })
          : t("row.declinedBy", { name }),
        tone: "neutral",
      });
    }
    if (task.status === "cancelled") marks.push({ label: t("row.cancelled"), tone: "neutral" });
    return {
      // Spec 010 (AC-4.5): a renewal's words before its name.
      title: renewalTitle(renewalWords, task),
      type: task.type,
      typeLabel: t(`type.${task.type}`),
      when: taskWhen(task, timeZone),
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
      eventName: task.event?.title,
      marks,
      faded: task.status === "done",
      href: `/tasks/${task.id}`,
    };
  };
}

/** Names by member id, for saying who changed a task a moment ago (research R3). */
export function peopleNames(members: readonly HouseMember[]): Record<string, string> {
  return Object.fromEntries(members.map((member) => [member.id, member.displayName]));
}
