"use client";

import { useTranslations } from "next-intl";

import { toast, updateToast } from "@/ui";

import { refreshScreen } from "../screen-refresh";

import type { TaskActionResult } from "./actions";

/**
 * Shows "<deleted>" with "Undo" (spec 007, AC-1.10), as money does (spec
 * 006, AC-3.2): pressing "Undo" keeps the message open, saying "Undoing…",
 * until the task is back and the screen shows it; the message then says so,
 * or why it couldn't.
 */
export function useTaskUndoToast() {
  const t = useTranslations("tasks.actions");
  const common = useTranslations("common");
  const errors = useTranslations("tasksErrors");
  return (deleted: string, restore: () => Promise<TaskActionResult>, restored: string) =>
    toast({
      message: deleted,
      action: {
        label: t("undo"),
        pendingLabel: common("undoing"),
        onPress: async (toastId) => {
          let undone: TaskActionResult;
          try {
            undone = await restore();
          } catch {
            // No answer from the server (no connection, or it failed).
            updateToast(toastId, { message: t("undoFailed"), tone: "danger" });
            return;
          }
          if (undone === null) {
            await refreshScreen();
            updateToast(toastId, { message: restored, tone: "success" });
          } else {
            updateToast(toastId, { message: errors(undone.error.code), tone: "danger" });
          }
        },
      },
    });
}
