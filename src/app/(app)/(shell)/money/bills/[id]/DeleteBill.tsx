"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Text, Trash2 } from "@/ui";

import type { MoneyFormError } from "../../expenses/actions";
import { deleteBillAction, restoreBillAction } from "../actions";
import { useUndoToast } from "../../UndoDelete";

/**
 * "Delete bill" (spec 003, AC-3.10): deletes at once, goes back to the
 * bills list and offers "Undo" for a few seconds. The bill's expenses stay.
 */
export function DeleteBill({ billId }: { billId: string }) {
  const t = useTranslations("money.bills");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const showUndo = useUndoToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);

  function remove() {
    startTransition(async () => {
      const result = await deleteBillAction(billId);
      if (result) {
        setError(result.error);
        return;
      }
      showUndo(t("deleted"), () => restoreBillAction(billId), t("restored"));
      router.push("/money/bills");
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button variant="danger" icon={Trash2} loading={pending} onClick={remove}>
        {t("delete")}
      </Button>
    </div>
  );
}
