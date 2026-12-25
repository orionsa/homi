"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { Button, Text, toast, useDesign } from "@/ui";

import type { MoneyFormError } from "../expenses/actions";
import { confirmPeriodAction } from "./actions";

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
  oneOfMany = false,
}: {
  billId: string;
  dueMonth: string;
  name: string;
  back: string;
  /** Several bills are waiting: in the new look no card has more than one solid button (spec 012, AC-4.1). */
  oneOfMany?: boolean;
}) {
  const inNewLook = useDesign().kind === "look";
  const t = useTranslations("money");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);

  // Sent from here rather than through the form's action: the row leaves the
  // card as soon as the payment is confirmed, and the message must still show.
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await confirmPeriodAction(null, formData);
      if (!result) return;
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({
        message: result.done === "alreadyPaid" ? t("bills.alreadyPaid") : t("bills.confirmed"),
        tone: result.done === "alreadyPaid" ? "warning" : "success",
      });
      router.refresh();
    });
  }

  return (
    <form onSubmit={send} className="flex flex-col items-end gap-1">
      <input type="hidden" name="billId" value={billId} />
      <input type="hidden" name="dueMonth" value={dueMonth} />
      <input type="hidden" name="back" value={back} />
      <Button
        type="submit"
        size="sm"
        variant={oneOfMany && inNewLook ? "secondary" : "primary"}
        loading={pending}
        aria-label={`${t("bills.paid")}: ${name}`}
      >
        {t("bills.paid")}
      </Button>
      {error ? (
        <div role="alert">
          <Text tone="danger" variant="caption">
            {errors(error.code, { remaining: "" })}
          </Text>
        </div>
      ) : null}
    </form>
  );
}
