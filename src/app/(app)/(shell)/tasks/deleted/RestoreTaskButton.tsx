"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, toast } from "@/ui";

import { restoreTaskAction } from "../actions";
import { TaskErrorText } from "../TaskError";
import type { TaskFormError } from "../tasks-server";

/** "Restore" on one deleted task; the list then shows it gone (AC-1.10). */
export function RestoreTaskButton({ taskId }: { taskId: string }) {
  const t = useTranslations("tasks.deletedPage");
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
            const result = await restoreTaskAction(taskId);
            if (result) {
              setError(result.error);
              return;
            }
            toast({ message: t("restored"), tone: "success" });
            router.refresh();
          })
        }
      >
        {t("restore")}
      </Button>
      <TaskErrorText error={error} />
    </div>
  );
}
