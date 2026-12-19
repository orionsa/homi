"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Pencil, Text, toast, Trash2, updateToast } from "@/ui";

import { refreshScreen } from "../screen-refresh";
import { deleteDocumentAction, restoreDocumentAction, type DocumentActionResult } from "./actions";

/**
 * A document's Edit and Delete (spec 010, AC-6.1, AC-6.2). Delete goes back
 * to Documents and offers "Undo" for the usual time, as tasks and money do:
 * pressing it keeps the message open, saying "Undoing…", until the document
 * is back and the screen shows it.
 */
export function DocumentButtons({ documentId }: { documentId: string }) {
  const t = useTranslations("documents.actions");
  const common = useTranslations("common");
  const errors = useTranslations("documents.errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    startTransition(async () => {
      const result = await deleteDocumentAction(documentId);
      if (result) {
        setError(errors(result.error));
        return;
      }
      toast({
        message: t("deleted"),
        action: {
          label: t("undo"),
          pendingLabel: common("undoing"),
          onPress: async (toastId) => {
            let undone: DocumentActionResult;
            try {
              undone = await restoreDocumentAction(documentId);
            } catch {
              updateToast(toastId, { message: t("undoFailed"), tone: "danger" });
              return;
            }
            if (undone === null) {
              await refreshScreen();
              updateToast(toastId, { message: t("restored"), tone: "success" });
            } else {
              updateToast(toastId, { message: errors(undone.error), tone: "danger" });
            }
          },
        },
      });
      router.push("/documents");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <div role="alert">
          <Text tone="danger">{error}</Text>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" icon={Pencil} href={`/documents/${documentId}/edit`}>
          {t("edit")}
        </Button>
        <Button variant="danger" icon={Trash2} loading={pending} onClick={remove}>
          {t("delete")}
        </Button>
      </div>
    </div>
  );
}
