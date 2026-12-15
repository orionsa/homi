"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { parseShekels } from "@/lib/money";
import { AmountInput, Button, Input, SegmentedControl, Select, Text, toast } from "@/ui";

import { saveIncomeEntryAction, type IncomeFormState } from "../../actions";

export type EntryFormProps = {
  entryId: string;
  recurring: boolean;
  amount: number;
  receivedOn: string;
  /** "household" or a member's id. */
  owner: string;
  description: string;
  owners: readonly { value: string; label: string }[];
};

/**
 * One income entry (spec 003, AC-4.4, AC-4.5): a month of recurring income
 * asks "just this month" or "from now on" when its amount changes; a one-off
 * entry's date and whose can change too.
 */
export function EntryForm(props: EntryFormProps) {
  const t = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<IncomeFormState, FormData>(
    saveIncomeEntryAction,
    null,
  );
  const [amount, setAmount] = useState<number | null>(props.amount);
  const [scope, setScope] = useState<"this" | "from-now-on">("this");
  const [amountError, setAmountError] = useState<string | undefined>();
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("income.saved"), tone: "success" });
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
      <input type="hidden" name="entryId" value={props.entryId} />
      <input type="hidden" name="initial_memberId" value={props.owner} />
      <AmountInput
        label={t("income.amount")}
        name="amount"
        defaultValue={props.amount}
        errorMessage={(reason) => amountErrors(reason)}
        error={amountError}
        onValueChange={(value) => {
          setAmount(value);
          setAmountError(undefined);
        }}
        required
      />
      {props.recurring && amount !== props.amount ? (
        <div className="flex flex-col gap-1">
          <Text tone="muted">{t("income.monthsScopeHint")}</Text>
          <SegmentedControl
            legend={t("scope.legend")}
            options={[
              { value: "this", label: t("scope.justThis") },
              { value: "from-now-on", label: t("scope.fromNow") },
            ]}
            value={scope}
            onChange={setScope}
            name="scope"
          />
        </div>
      ) : null}
      {props.recurring ? null : (
        <>
          <Input
            label={t("income.receivedOn")}
            type="date"
            name="receivedOn"
            defaultValue={props.receivedOn}
          />
          <Select
            label={t("income.whose")}
            name="memberId"
            defaultValue={props.owner}
            options={props.owners}
          />
        </>
      )}
      <Input
        label={t("income.description")}
        name="description"
        defaultValue={props.description}
        maxLength={200}
      />
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("income.save")}
      </Button>
    </form>
  );
}
