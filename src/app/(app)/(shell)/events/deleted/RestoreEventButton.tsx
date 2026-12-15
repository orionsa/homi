"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, toast } from "@/ui";

import { TaskErrorText } from "../../tasks/TaskError";
import type { TaskFormError } from "../../tasks/tasks-server";
import { restoreEventAction } from "../actions";

/** "Restore" on one deleted event; its tasks show its name again (AC-6.6). */
export function RestoreEventButton({ eventId }: { eventId: string }) {
  const t = useTranslations("events.deletedPage");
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
            const result = await restoreEventAction(eventId);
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
