"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button, Dialog } from "@/ui";

import { disconnectDriveAction } from "./actions";

/** "Disconnect Google Drive" and its confirmation (spec 011, AC-6.5). */
export function DisconnectDrive() {
  const t = useTranslations("export.disconnect");
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button variant="secondary" loading={pending} onClick={() => setOpen(true)}>
        {t("button")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("text")}
        confirmLabel={t("confirm")}
        cancelLabel={t("cancel")}
        tone="danger"
        onConfirm={() => startTransition(() => disconnectDriveAction())}
      />
    </>
  );
}
