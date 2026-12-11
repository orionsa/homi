"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Text, toast, Trash2 } from "@/ui";

import { deleteExpenseAction, restoreExpenseAction, type MoneyFormError } from "../actions";

/**
 * "Delete expense" (spec 003, AC-1.7): deletes at once, goes back to the
 * expense's month, and offers "Undo" for a few seconds. "Undo" brings it
 * back unchanged; so does "Deleted" in money settings, later.
 */
export function DeleteExpense({ expenseId }: { expenseId: string }) {
  const t = useTranslations("money.expense");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);

  function remove() {
    startTransition(async () => {
      const result = await deleteExpenseAction(expenseId);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({
        message: t("deleted"),
        action: {
          label: t("undo"),
          onPress: () => {
            void restoreExpenseAction(expenseId).then((undone) => {
              if (undone === null) {
                toast({ message: t("restored"), tone: "success" });
                router.refresh();
              } else {
                toast({ message: errors(undone.error.code), tone: "danger" });
              }
            });
          },
        },
      });
      router.push(`/money?month=${result.month}`);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code)}</Text>
        </div>
      ) : null}
      <Button variant="danger" icon={Trash2} loading={pending} onClick={remove}>
        {t("delete")}
      </Button>
    </div>
  );
}
