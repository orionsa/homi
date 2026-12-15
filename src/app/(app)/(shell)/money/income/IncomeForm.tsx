"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { parseShekels } from "@/lib/money";
import { AmountInput, Button, Input, SegmentedControl, Select, Text, toast } from "@/ui";

import { addIncomeAction, type IncomeFormState } from "./actions";

export type IncomeFormProps = {
  owners: readonly { value: string; label: string }[];
  /** The caller's member id: income is theirs unless another is chosen. */
  me: string;
  today: string;
  thisMonth: string;
  months: readonly { value: string; label: string }[];
};

/**
 * New income (spec 003, AC-4.1, AC-4.3; contracts/routes.md
 * `/money/income/new`): one-off (amount, date, whose, description) or every
 * month (name, monthly amount, whose, from month, until month).
 */
export function IncomeForm({ owners, me, today, thisMonth, months }: IncomeFormProps) {
  const t = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<IncomeFormState, FormData>(addIncomeAction, null);
  const [kind, setKind] = useState<"one_off" | "recurring">("one_off");
  const [amountError, setAmountError] = useState<string | undefined>();
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("income.added"), tone: "success" });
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
      <SegmentedControl
        legend={t("income.kind")}
        options={(["one_off", "recurring"] as const).map((value) => ({
          value,
          label: t(`income.kinds.${value}`),
        }))}
        value={kind}
        onChange={setKind}
        name="kind"
      />
      {kind === "recurring" ? (
        <Input label={t("income.name")} name="name" maxLength={60} required />
      ) : null}
      <AmountInput
        label={kind === "recurring" ? t("income.monthlyAmount") : t("income.amount")}
        name="amount"
        errorMessage={(reason) => amountErrors(reason)}
        error={amountError}
        onValueChange={() => setAmountError(undefined)}
        required
        autoFocus
      />
      <Select label={t("income.whose")} name="memberId" defaultValue={me} options={owners} />
      {kind === "recurring" ? (
        <>
          <Select
            label={t("income.startsMonth")}
            name="startsMonth"
            defaultValue={thisMonth}
            options={months}
          />
          <Select
            label={t("income.endsMonth")}
            name="endsMonth"
            defaultValue=""
            options={[{ value: "", label: t("income.noEnd") }, ...months]}
          />
        </>
      ) : (
        <>
          <Input
            label={t("income.receivedOn")}
            type="date"
            name="receivedOn"
            defaultValue={today}
          />
          <Input label={t("income.description")} name="description" maxLength={200} />
        </>
      )}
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
