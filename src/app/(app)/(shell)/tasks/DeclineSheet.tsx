"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BottomSheet, Button, TextArea } from "@/ui";

/**
 * "Decline" (spec 007, AC-2.4): a sheet with an optional reason (up to 200
 * characters), which the person who asked will see (AC-2.5).
 */
export function DeclineSheet({
  open,
  onOpenChange,
  onDecline,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDecline: (reason: string) => void;
  pending: boolean;
}) {
  const t = useTranslations("tasks.answer");
  const [reason, setReason] = useState("");
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("sheetTitle")}
      closeLabel={t("close")}
    >
      <div className="flex flex-col gap-4 pb-2">
        <TextArea
          label={t("reason")}
          hint={t("reasonHint")}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={200}
          rows={2}
        />
        <Button variant="danger" loading={pending} onClick={() => onDecline(reason)} fullWidth>
          {t("confirm")}
        </Button>
      </div>
    </BottomSheet>
  );
}
