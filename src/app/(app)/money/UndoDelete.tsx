"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Text, toast, Trash2 } from "@/ui";

import type { MoneyFormError } from "./expenses/actions";

type Result = { error: MoneyFormError } | null;

/**
 * A "Delete" button for a money record with "Undo" (spec 003, research
 * R10): deletes at once, goes to `to`, and offers "Undo" for a few seconds;
 * "Deleted" in money settings can bring it back later too.
 */
export function UndoDelete({
  remove,
  restore,
  to,
  labels,
}: {
  remove: () => Promise<Result>;
  restore: () => Promise<Result>;
  to: string;
  labels: { button: string; deleted: string; restored: string };
}) {
  const t = useTranslations("money.expense");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);

  function press() {
    startTransition(async () => {
      const result = await remove();
      if (result) {
        setError(result.error);
        return;
      }
      toast({
        message: labels.deleted,
        action: {
          label: t("undo"),
          onPress: () => {
            void restore().then((undone) => {
              if (undone === null) {
                toast({ message: labels.restored, tone: "success" });
                router.refresh();
              } else {
                toast({ message: errors(undone.error.code, { remaining: "" }), tone: "danger" });
              }
            });
          },
        },
      });
      router.push(to);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button variant="danger" icon={Trash2} loading={pending} onClick={press}>
        {labels.button}
      </Button>
    </div>
  );
}
