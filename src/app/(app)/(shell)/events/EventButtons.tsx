"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Pencil, Trash2 } from "@/ui";

import { TaskErrorText } from "../tasks/TaskError";
import type { TaskFormError } from "../tasks/tasks-server";
import { useTaskUndoToast } from "../tasks/useTaskUndoToast";
import { deleteEventAction, restoreEventAction } from "./actions";

/**
 * An event's Edit and Delete (spec 007, AC-6.6). Delete goes back to Events
 * and offers "Undo"; the event's tasks stay in Tasks either way.
 */
export function EventButtons({ eventId, editHref }: { eventId: string; editHref: string }) {
  const t = useTranslations("events.actions");
  const router = useRouter();
  const showUndo = useTaskUndoToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<TaskFormError | null>(null);

  function remove() {
    startTransition(async () => {
      const result = await deleteEventAction(eventId);
      if (result) {
        setError(result.error);
        return;
      }
      showUndo(t("deleted"), () => restoreEventAction(eventId), t("restored"));
      router.push("/events");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <TaskErrorText error={error} />
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" icon={Pencil} href={editHref}>
          {t("edit")}
        </Button>
        <Button variant="danger" icon={Trash2} loading={pending} onClick={remove}>
          {t("delete")}
        </Button>
      </div>
    </div>
  );
}
