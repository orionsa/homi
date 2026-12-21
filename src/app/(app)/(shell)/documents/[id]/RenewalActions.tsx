"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Input, Text, toast } from "@/ui";

import { recordRenewalAction, recreateRenewalAction } from "../actions";

/**
 * "Renewed? Enter the new expiry date" on a document whose renewal task was
 * done without one (spec 010, AC-5.3, AC-5.7): a date field and Save. A
 * date on or before the current one is refused, and says why.
 */
export function EnterNewDate({ documentId }: { documentId: string }) {
  const t = useTranslations("documents.page");
  const errors = useTranslations("documents.errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (!date) {
      setError(t("newDateMissing"));
      return;
    }
    startTransition(async () => {
      const result = await recordRenewalAction(documentId, date);
      if (result) {
        setError(errors(result.error));
        return;
      }
      setError(null);
      setDate("");
      toast({ message: t("dateSaved"), tone: "success" });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        label={t("newDate")}
        type="date"
        name="newExpiresOn"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        error={error ?? undefined}
      />
      <div>
        <Button loading={pending} onClick={save}>
          {t("saveDate")}
        </Button>
      </div>
    </div>
  );
}

/**
 * "Create the renewal task again" on a document whose renewal task was
 * cancelled or deleted (spec 010, AC-5.6): a new task in the open pool.
 */
export function RecreateRenewal({ documentId }: { documentId: string }) {
  const t = useTranslations("documents.page");
  const errors = useTranslations("documents.errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function recreate() {
    startTransition(async () => {
      const result = await recreateRenewalAction(documentId);
      if (result) {
        setError(errors(result.error));
        router.refresh();
        return;
      }
      setError(null);
      toast({ message: t("recreated"), tone: "success" });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <div role="alert">
          <Text tone="danger">{error}</Text>
        </div>
      ) : null}
      <div>
        <Button variant="secondary" loading={pending} onClick={recreate}>
          {t("recreate")}
        </Button>
      </div>
    </div>
  );
}
