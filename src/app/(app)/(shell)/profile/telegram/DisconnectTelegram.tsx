"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button, Dialog } from "@/ui";

import { disconnectTelegramAction } from "./actions";

/** "Disconnect Telegram" and its confirmation (spec 016, AC-1.6). */
export function DisconnectTelegram() {
  const t = useTranslations("assistant.profile.disconnect");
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
        onConfirm={() => startTransition(() => disconnectTelegramAction())}
      />
    </>
  );
}
