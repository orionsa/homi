"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, toast, Unlink } from "@/ui";

import { TaskErrorText } from "../tasks/TaskError";
import type { TaskFormError } from "../tasks/tasks-server";
import { unlinkTaskAction } from "./actions";

/** "Remove from the event" on one of its tasks (spec 007, AC-6.4): the task itself doesn't change. */
export function UnlinkTaskButton({ eventId, taskId }: { eventId: string; taskId: string }) {
  const t = useTranslations("events.page");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<TaskFormError | null>(null);
  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        icon={Unlink}
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await unlinkTaskAction(eventId, taskId);
            // Moved to another event meanwhile: the general "someone changed this
            // task" says it best (the status didn't change), and the page refreshes.
            setError(result ? { code: result.error.code } : null);
            if (!result) toast({ message: t("unlinked"), tone: "success" });
            router.refresh();
          })
        }
      >
        {t("unlink")}
      </Button>
      <TaskErrorText error={error} />
    </div>
  );
}
