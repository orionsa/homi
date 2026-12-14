"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { BottomSheet, Button, Link2, Text, toast } from "@/ui";

import { TaskErrorText } from "../tasks/TaskError";
import type { TaskFormError } from "../tasks/tasks-server";
import { linkTaskAction } from "./actions";

/**
 * "Link a task" (spec 007, AC-6.4): a sheet of the house's tasks not done
 * or cancelled and not already in this event; choosing one links it, and
 * nothing else on the task changes. A task in another event moves to this
 * one.
 */
export function LinkTaskButton({
  eventId,
  tasks,
}: {
  eventId: string;
  /** The tasks that can be linked: their title, and the event they're in now. */
  tasks: readonly { id: string; title: string; eventName?: string }[];
}) {
  const t = useTranslations("events");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<TaskFormError | null>(null);

  function link(taskId: string) {
    startTransition(async () => {
      const result = await linkTaskAction(eventId, taskId);
      if (result) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setError(null);
      toast({ message: t("page.linked"), tone: "success" });
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="secondary" icon={Link2} onClick={() => setOpen(true)}>
        {t("page.linkTask")}
      </Button>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={t("link.title")}
        closeLabel={t("link.close")}
      >
        <div className="flex flex-col gap-2">
          <TaskErrorText error={error} />
          {tasks.length === 0 ? (
            <Text tone="muted">{t("link.none")}</Text>
          ) : (
            <ul className="flex flex-col gap-1" aria-label={t("link.title")}>
              {tasks.map((task) => (
                <li key={task.id}>
                  <Button
                    variant="ghost"
                    fullWidth
                    wrap
                    disabled={pending}
                    onClick={() => link(task.id)}
                  >
                    {task.eventName ? `${task.title} · ${task.eventName}` : task.title}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
