"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Text, toast } from "@/ui";

import { restoreDocumentAction } from "../actions";

/** "Restore" on one deleted document (AC-6.3). */
export function RestoreDocumentButton({ documentId }: { documentId: string }) {
  const t = useTranslations("documents");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await restoreDocumentAction(documentId);
            if (result) {
              setError(t(`errors.${result.error}`));
              return;
            }
            toast({ message: t("actions.restored"), tone: "success" });
            router.refresh();
          })
        }
      >
        {t("deletedPage.restore")}
      </Button>
      {error ? (
        <div role="alert">
          <Text tone="danger">{error}</Text>
        </div>
      ) : null}
    </div>
  );
}
