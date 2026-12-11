"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Text, toast } from "@/ui";

import type { MoneyFormError } from "../../../expenses/actions";
import { skipPeriodAction } from "../../actions";

/** "Skip this payment" (spec 003, edge case): it stops counting and waiting; "Deleted" brings it back. */
export function SkipPeriod({ billId, dueMonth }: { billId: string; dueMonth: string }) {
  const t = useTranslations("money.bills");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button
        variant="ghost"
        loading={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await skipPeriodAction(billId, dueMonth);
            if (result) {
              setError(result.error);
              return;
            }
            toast({ message: t("skipped"), tone: "success" });
            router.push(`/money/bills/${billId}`);
          })
        }
      >
        {t("skip")}
      </Button>
    </div>
  );
}
