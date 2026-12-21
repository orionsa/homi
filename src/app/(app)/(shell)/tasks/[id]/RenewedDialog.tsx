"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { BottomSheet, Button, Input, toast } from "@/ui";

import { recordRenewalAction } from "../../documents/actions";

/**
 * "Renewed until?" after a renewal task is marked done in the app (spec 010,
 * AC-5.1; contracts/routes.md `/tasks/[id]`): the document's new expiry date,
 * with Save and Skip. A refused date (on or before the current one) says why
 * and keeps it open; the task stays done either way. Skip, Escape or the
 * close button leave the document asking for the date (AC-5.3). `onDone`
 * runs once when it closes, saved or not, so "Did this cost anything?" can
 * follow (AC-5.2).
 */
export function RenewedDialog({
  documentId,
  open,
  onOpenChange,
  onDone,
}: {
  documentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const t = useTranslations("tasks.renewal");
  const errors = useTranslations("documents.errors");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState("");

  function close() {
    setError(null);
    onOpenChange(false);
    onDone();
  }

  function save() {
    const value = date;
    if (!value) {
      setError(t("newDateMissing"));
      return;
    }
    startTransition(async () => {
      const result = await recordRenewalAction(documentId, value);
      if (result) {
        setError(errors(result.error));
        return;
      }
      toast({ message: t("saved"), tone: "success" });
      close();
    });
  }

  return (
    <BottomSheet
      open={open}
      // While a date is being saved it stays open, so a refusal is seen.
      onOpenChange={(next) => (next ? onOpenChange(true) : pending ? undefined : close())}
      title={t("renewedTitle")}
      closeLabel={t("close")}
    >
      <div className="flex flex-col gap-4 pb-2">
        <Input
          label={t("newDate")}
          hint={t("renewedHint")}
          type="date"
          name="newExpiresOn"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          error={error ?? undefined}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={close} disabled={pending}>
            {t("skip")}
          </Button>
          <Button loading={pending} onClick={save}>
            {t("save")}
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
