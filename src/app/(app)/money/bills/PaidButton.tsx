"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";

import { Button, Text, toast } from "@/ui";

import { confirmPeriodAction, type ConfirmState } from "./actions";

/**
 * "Paid" on the "Bills waiting for you" card (spec 003, AC-3.3): one tap
 * confirms a fixed bill's payment with its expected amount and date. The
 * page then shows it gone from the card.
 */
export function PaidButton({
  billId,
  dueMonth,
  name,
  back,
}: {
  billId: string;
  dueMonth: string;
  name: string;
  back: string;
}) {
  const t = useTranslations("money");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<ConfirmState, FormData>(
    confirmPeriodAction,
    null,
  );
  useEffect(() => {
    if (state && "done" in state) {
      toast({
        message: state.done === "alreadyPaid" ? t("bills.alreadyPaid") : t("bills.confirmed"),
        tone: state.done === "alreadyPaid" ? "warning" : "success",
      });
      router.refresh();
    }
  }, [state, router, t]);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="billId" value={billId} />
      <input type="hidden" name="dueMonth" value={dueMonth} />
      <input type="hidden" name="back" value={back} />
      <Button type="submit" size="sm" loading={pending} aria-label={`${t("bills.paid")}: ${name}`}>
        {t("bills.paid")}
      </Button>
      {state && "error" in state ? (
        <div role="alert">
          <Text tone="danger" variant="caption">
            {errors(state.error.code, { remaining: "" })}
          </Text>
        </div>
      ) : null}
    </form>
  );
}
