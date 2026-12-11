"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Text, toast, Trash2, updateToast } from "@/ui";

import { refreshScreen } from "../screen-refresh";

import type { MoneyFormError } from "./expenses/actions";

type Result = { error: MoneyFormError } | null;

/**
 * Shows "<deleted>" with "Undo" (spec 003, research R10). Spec 006 (AC-3.2):
 * pressing "Undo" keeps the message open, saying "Undoing…", until the record
 * is back; the message then says so, or why it couldn't.
 *
 * After the record is restored, the screen being shown is refreshed, and the
 * message says "restored" only once the record is back on it
 * (`refreshScreen`, done by the frame, which stays while screens change).
 */
export function useUndoToast() {
  const t = useTranslations("money.expense");
  const common = useTranslations("common");
  const errors = useTranslations("financeErrors");
  return (deleted: string, restore: () => Promise<Result>, restored: string) =>
    toast({
      message: deleted,
      action: {
        label: t("undo"),
        pendingLabel: common("undoing"),
        onPress: async (toastId) => {
          let undone: Result;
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
            updateToast(toastId, {
              message: errors(undone.error.code, { remaining: "" }),
              tone: "danger",
            });
          }
        },
      },
    });
}

/**
 * A "Delete" button for a money record with "Undo" (spec 003, research
 * R10): deletes at once, goes to `to`, and offers "Undo" for a few seconds;
 * "Deleted" in money settings can bring it back later too.
 */
export function UndoDelete({
  remove,
  restore,
  to,
  labels,
}: {
  remove: () => Promise<Result>;
  restore: () => Promise<Result>;
  to: string;
  labels: { button: string; deleted: string; restored: string };
}) {
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const showUndo = useUndoToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);

  function press() {
    startTransition(async () => {
      const result = await remove();
      if (result) {
        setError(result.error);
        return;
      }
      showUndo(labels.deleted, restore, labels.restored);
      router.push(to);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button variant="danger" icon={Trash2} loading={pending} onClick={press}>
        {labels.button}
      </Button>
    </div>
  );
}
