"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { formatMoney } from "@/lib/format";
import { parseShekels } from "@/lib/money";
import { AmountInput, Button, Input, Text, toast } from "@/ui";

import { saveRefundAction, type RefundFormState } from "./actions";

/**
 * A refund's form (spec 003, AC-5.1, AC-5.2, AC-5.7): the amount, the date
 * received (today) and a description, with how much can still be refunded.
 */
export function RefundForm(props: {
  expenseId: string;
  refundId?: string;
  /** At most this much: the expense minus its other refunds. */
  maxAmount: number;
  amount?: number;
  receivedOn: string;
  description: string;
}) {
  const t = useTranslations("money.refunds");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<RefundFormState, FormData>(
    saveRefundAction,
    null,
  );
  const [amountError, setAmountError] = useState<string | undefined>();
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t(state.done), tone: "success" });
      router.push(state.to);
    }
  }, [state, router, t]);

  function checkBeforeSending(event: FormEvent<HTMLFormElement>) {
    const parsed = parseShekels(String(new FormData(event.currentTarget).get("amount") ?? ""));
    const wrong = parsed.ok ? undefined : amountErrors(parsed.error);
    setAmountError(wrong);
    if (wrong) {
      event.preventDefault();
      return;
    }
    sendKeepingValues(event, action);
  }

  const error = state && "error" in state ? state.error : null;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="expenseId" value={props.expenseId} />
      {props.refundId ? <input type="hidden" name="refundId" value={props.refundId} /> : null}
      <AmountInput
        label={t("amount")}
        name="amount"
        defaultValue={props.amount}
        hint={t("remaining", { amount: formatMoney(props.maxAmount) })}
        errorMessage={(reason) => amountErrors(reason)}
        error={amountError}
        onValueChange={() => setAmountError(undefined)}
        required
        autoFocus={!props.refundId}
      />
      <Input
        label={t("receivedOn")}
        type="date"
        name="receivedOn"
        defaultValue={props.receivedOn}
      />
      <Input
        label={t("description")}
        name="description"
        defaultValue={props.description}
        maxLength={200}
      />
      <Text tone="muted" variant="caption">
        {t("countsIn")}
      </Text>
      {error ? (
        <div role="alert">
          <Text tone="danger">
            {errors(error.code, { remaining: formatMoney(error.remaining ?? 0) })}
          </Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
    </form>
  );
}
