import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate, formatDay } from "@/lib/format";
import { getTask, isTaskError, type TaskPerson } from "@/modules/tasks";
import { Card, Chip, Text, UserText, type ChipTone } from "@/ui";

import { TaskButtons } from "../TaskButtons";
import { tasksPage } from "../tasks-server";
import { TasksScreen } from "../TasksScreen";

const STATUS_TONE: Record<string, ChipTone> = {
  open: "accent",
  waiting: "info",
  accepted: "success",
  done: "neutral",
  cancelled: "neutral",
};

/**
 * One task (spec 007; contracts/routes.md `/tasks/[id]`): its fields, its
 * status and who did what, and the buttons its status allows the person
 * (AC-1.3, AC-1.6–1.8), with Edit and Delete (AC-1.9, AC-1.10). Another
 * house's task, a deleted one or an unknown id: "page not found".
 */
export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await tasksPage();
  const { id } = await params;
  const t = await getTranslations("tasks");
  const task = await withUserTransaction(user, async (tx) => {
    try {
      return await getTask(tx, id);
    } catch (error) {
      if (isTaskError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!task) notFound();

  const nameOf = (person: TaskPerson) =>
    person.former ? t("page.formerMember", { name: person.name }) : person.name;
  const fields: { label: string; value: ReactNode }[] = [
    { label: t("page.type"), value: t(`type.${task.type}`) },
  ];
  if (task.dueOn) fields.push({ label: t("page.due"), value: formatDay(task.dueOn) });
  fields.push({
    label: t("page.assignee"),
    value: task.assignee ? <UserText>{nameOf(task.assignee)}</UserText> : t("row.open"),
  });
  if (task.forWhom.length > 0) {
    fields.push({
      label: t("page.forWhom"),
      value: <UserText>{task.forWhom.map(nameOf).join(", ")}</UserText>,
    });
  }
  if (task.description) {
    fields.push({
      label: t("page.description"),
      value: (
        <span className="whitespace-pre-line">
          <UserText>{task.description}</UserText>
        </span>
      ),
    });
  }

  const history: string[] = [];
  if (task.createdBy) history.push(t("page.createdBy", { name: nameOf(task.createdBy) }));
  if (task.status === "done" && task.doneBy && task.doneAt) {
    history.push(
      t("page.doneBy", {
        name: nameOf(task.doneBy),
        date: formatDate(task.doneAt, house.timeZone),
      }),
    );
  }
  if (task.status === "cancelled" && task.cancelledBy && task.cancelledAt) {
    history.push(
      t("page.cancelledBy", {
        name: nameOf(task.cancelledBy),
        date: formatDate(task.cancelledAt, house.timeZone),
      }),
    );
  }

  return (
    <TasksScreen title={task.title} userTitle back="/tasks" form>
      <div className="flex flex-wrap gap-2">
        <Chip tone={STATUS_TONE[task.status] ?? "neutral"}>{t(`status.${task.status}`)}</Chip>
        {task.overdue ? <Chip tone="warning">{t("row.overdue")}</Chip> : null}
      </div>
      <Card as="section">
        <dl className="flex flex-col gap-3">
          {fields.map((field) => (
            <div key={field.label} className="flex flex-col gap-0.5">
              <dt>
                <Text variant="caption" tone="muted">
                  {field.label}
                </Text>
              </dt>
              <dd>
                <Text>{field.value}</Text>
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      {history.map((line) => (
        <Text key={line} variant="caption" tone="muted">
          {line}
        </Text>
      ))}
      <TaskButtons
        taskId={task.id}
        status={task.status}
        buttons={task.buttons}
        editHref={`/tasks/${task.id}/edit`}
      />
    </TasksScreen>
  );
}
