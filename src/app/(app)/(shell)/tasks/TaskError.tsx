"use client";

import { useTranslations } from "next-intl";

import { Text } from "@/ui";

import type { TaskFormError } from "./tasks-server";

/** Why a change to a task was refused, in the person's language (messages "tasksErrors"). */
export function TaskErrorText({ error }: { error: TaskFormError | null }) {
  const errors = useTranslations("tasksErrors");
  if (!error) return null;
  return (
    <div role="alert">
      <Text tone="danger">{errors(error.code)}</Text>
    </div>
  );
}
