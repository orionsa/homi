"use client";

import { useTranslations } from "next-intl";

import { Text } from "@/ui";

import type { TaskFormError } from "./tasks-server";

/** Names of the house's members by id, to say who changed a task. */
export type PeopleNames = Readonly<Record<string, string>>;

/**
 * Why a change to a task was refused, in the person's language (messages
 * "tasksErrors"). When someone else changed it a moment before (`changed`,
 * research R3), it says what happened: "Dana just took this task".
 */
export function TaskErrorText({
  error,
  people = {},
}: {
  error: TaskFormError | null;
  people?: PeopleNames;
}) {
  const errors = useTranslations("tasksErrors");
  const changed = useTranslations("tasks.changed");
  if (!error) return null;
  let message = errors(error.code);
  if (error.code === "changed" && error.now) {
    const { status, assigneeId } = error.now;
    const name = (assigneeId ? people[assigneeId] : undefined) ?? changed("someone");
    if (status === "accepted" || status === "waiting") message = changed(status, { name });
    else if (status === "open" || status === "done" || status === "cancelled") {
      message = changed(status);
    }
  }
  return (
    <div role="alert">
      <Text tone="danger">{message}</Text>
    </div>
  );
}
