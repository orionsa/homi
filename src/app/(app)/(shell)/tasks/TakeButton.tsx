"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, toast } from "@/ui";

import { takeTaskAction } from "./actions";
import { TaskErrorText, type PeopleNames } from "./TaskError";
import type { TaskFormError } from "./tasks-server";

/**
 * "I'll take it" on an open task (spec 007, AC-1.3): no confirmation. If
 * someone took it a moment before, the person is told and the list is
 * refreshed to show who has it (research R3).
 */
export function TakeButton({ taskId, people }: { taskId: string; people: PeopleNames }) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<TaskFormError | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await takeTaskAction(taskId);
            setError(result?.error ?? null);
            if (!result) toast({ message: t("taken"), tone: "success" });
            router.refresh();
          })
        }
      >
        {t("take")}
      </Button>
      <TaskErrorText error={error} people={people} />
    </div>
  );
}
