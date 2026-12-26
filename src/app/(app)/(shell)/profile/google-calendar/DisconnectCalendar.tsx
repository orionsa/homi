"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button, Dialog } from "@/ui";

import { disconnectCalendarAction } from "./actions";

/** "Disconnect Google Calendar" and its confirmation (spec 013, AC-6.1). */
export function DisconnectCalendar() {
  const t = useTranslations("googleCalendar.disconnect");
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
        onConfirm={() => startTransition(() => disconnectCalendarAction())}
      />
    </>
  );
}
