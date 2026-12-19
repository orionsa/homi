"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { DocumentErrorCode } from "@/modules/documents";
import { Text, toast } from "@/ui";

import { attachFileAction, removeFileAction } from "../actions";
import { FileField, type ShownFile } from "../FileField";

/**
 * A document's file on its page (spec 010, AC-1.5, AC-6.4): "Open" in a new
 * tab, "Replace" and "Remove", or "Attach a file". A chosen file is stored at
 * once; the old one is kept but can no longer be opened.
 */
export function DocumentFile({ documentId, file }: { documentId: string; file: ShownFile | null }) {
  const t = useTranslations("documents.file");
  const errors = useTranslations("documents.errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<DocumentErrorCode | null>(null);

  const run = (step: () => Promise<{ error: DocumentErrorCode } | null>, done: string) => {
    setError(null);
    startTransition(async () => {
      const result = await step();
      if (result) setError(result.error);
      else toast({ message: done, tone: "success" });
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <FileField
        file={file}
        busy={pending}
        onFile={(chosen) => {
          const form = new FormData();
          form.append("file", chosen);
          run(() => attachFileAction(documentId, form), t("attached"));
        }}
        onRemove={() => run(() => removeFileAction(documentId), t("removed"))}
      />
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error)}</Text>
        </div>
      ) : null}
    </div>
  );
}
