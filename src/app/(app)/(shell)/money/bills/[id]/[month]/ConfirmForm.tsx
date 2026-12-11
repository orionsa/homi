"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { parseShekels } from "@/lib/money";
import { AmountInput, Button, Input, Select, Text, toast } from "@/ui";

import type { MoneyFormError } from "../../../expenses/actions";
import { confirmPeriodAction } from "../../actions";

export type ConfirmFormProps = {
  billId: string;
  dueMonth: string;
  isFixed: boolean;
  /** Fixed: the expected amount, changeable for this payment only. */
  amount: number;
  /** The date to start with: the due date (fixed) or today (variable). */
  paidOn: string;
  /** Variable: the months the payment covers, prefilled and changeable. */
  coversFrom: string;
  coversMonths: number;
  /** The months that can be chosen as the first covered month, with their names. */
  monthChoices: readonly { value: string; label: string }[];
  back: string;
};

/**
 * "Paid" for a fixed bill, "Enter amount" for a variable one (spec 003,
 * AC-3.3, AC-3.7): one payment becomes a real expense. A fixed bill's date
 * and amount are prefilled; a variable bill asks for the real amount, the
 * date paid (today) and the months it covers.
 */
export function ConfirmForm(props: ConfirmFormProps) {
  const t = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [amountError, setAmountError] = useState<string | undefined>();
  const [error, setError] = useState<MoneyFormError | null>(null);

  // Sent from here rather than through the form's action: once the payment
  // is confirmed the page shows its expense instead of this form, and the
  // message and the move to the bill's page must still happen.
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = parseShekels(String(formData.get("amount") ?? ""));
    const wrong = parsed.ok ? undefined : amountErrors(parsed.error);
    setAmountError(wrong);
    if (wrong) return;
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
      router.push(result.to);
    });
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="billId" value={props.billId} />
      <input type="hidden" name="dueMonth" value={props.dueMonth} />
      <input type="hidden" name="back" value={props.back} />
      <AmountInput
        label={props.isFixed ? t("amount") : t("bills.realAmount")}
        name="amount"
        defaultValue={props.isFixed ? props.amount : undefined}
        errorMessage={(reason) => amountErrors(reason)}
        error={amountError}
        onValueChange={() => setAmountError(undefined)}
        required
        autoFocus={!props.isFixed}
      />
      <Input label={t("bills.paidOn")} type="date" name="paidOn" defaultValue={props.paidOn} />
      {props.isFixed ? null : (
        <>
          <Select
            label={t("bills.coversFrom")}
            name="coversFrom"
            defaultValue={props.coversFrom}
            options={props.monthChoices}
          />
          <Select
            label={t("bills.coversMonths")}
            name="coversMonths"
            defaultValue={String(props.coversMonths)}
            options={Array.from({ length: 12 }, (_, index) => ({
              value: String(index + 1),
              label: String(index + 1),
            }))}
          />
        </>
      )}
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {props.isFixed ? t("bills.paid") : t("bills.enterAmount")}
      </Button>
    </form>
  );
}
