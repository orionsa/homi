"use client";

import { useTranslations } from "next-intl";
import { useId, useRef, useState, useTransition } from "react";

import { formatFileSize } from "@/lib/document-files/paths";
import { isolate } from "@/lib/format";
import { Button, FileRow, ListSection, Text } from "@/ui";

import { prepareDocumentFile } from "./prepare-file";

/** A document's file as a screen shows it. */
export type ShownFile = {
  name: string;
  size: number;
  kind: "pdf" | "photo";
  /** Where it opens (`/document-files/<path>`); none while it's only chosen, not yet saved. */
  href?: string;
};

/** The kind of a file, from its type or its name. */
export const kindOf = (file: { type?: string; name: string }): ShownFile["kind"] =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? "pdf" : "photo";

/**
 * A document's one file (spec 010, AC-1.5, AC-6.4; contracts/routes.md):
 * the file with "Open", "Replace" and "Remove" (`FileRow`), or "Attach a
 * file" when there's none. A chosen file is got ready on the phone first
 * (`prepareDocumentFile`: a PDF as it is, a photo made smaller), and what's
 * refused is said in words. What happens to the file is up to the screen:
 * the form keeps it until Save, a document's page stores it at once.
 */
export function FileField({
  file,
  onFile,
  onRemove,
  busy = false,
  heading = "h2",
}: {
  file: ShownFile | null;
  onFile: (file: File) => void;
  onRemove: () => void;
  busy?: boolean;
  /** A page section's heading, or a form field's label. */
  heading?: "h2" | "label";
}) {
  const t = useTranslations("documents.file");
  const errors = useTranslations("documents.errors");
  const chooser = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [preparing, startPreparing] = useTransition();
  const [refused, setRefused] = useState<"file-too-big" | "file-type" | null>(null);
  const working = busy || preparing;

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setRefused(null);
    startPreparing(async () => {
      const ready = await prepareDocumentFile(chosen);
      if (chooser.current) chooser.current.value = "";
      if ("error" in ready) setRefused(ready.error);
      else onFile(ready.file);
    });
  };
  const openChooser = () => chooser.current?.click();

  const field = (
    <>
      {file ? (
        <FileRow
          kind={file.kind}
          name={file.name}
          size={isolate(formatFileSize(file.size))}
          open={file.href ? { label: t("open"), href: file.href } : undefined}
          replace={{ label: t("replace"), onReplace: openChooser, disabled: working }}
          remove={{ label: t("remove"), onRemove, disabled: working }}
        />
      ) : (
        <div className="flex">
          <Button variant="secondary" onClick={openChooser} loading={working}>
            {t("attach")}
          </Button>
        </div>
      )}
      <Text variant="caption" tone="muted">
        {t("hint")}
      </Text>
      <input
        ref={chooser}
        type="file"
        accept="application/pdf,image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        data-testid="document-file"
        onChange={(event) => choose(event.target.files?.[0])}
      />
      <p role="status" className="text-start text-caption text-muted-foreground">
        {preparing ? t("working") : null}
      </p>
      {refused ? (
        <p role="alert" className="text-start text-caption text-danger">
          {errors(refused)}
        </p>
      ) : null}
    </>
  );
  // On a document's page it's a section like the others; in the form, a field.
  return heading === "h2" ? (
    <ListSection title={t("title")} id={titleId}>
      {field}
    </ListSection>
  ) : (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <Text variant="label" as="span" id={titleId}>
        {t("title")}
      </Text>
      {field}
    </section>
  );
}
