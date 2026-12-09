"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, type FormEvent } from "react";

import { formatMoney } from "@/lib/format";
import { parseShekels } from "@/lib/money";
import {
  AmountInput,
  Button,
  CategoryPicker,
  Input,
  SegmentedControl,
  Select,
  Text,
  toast,
  type CategoryChoice,
} from "@/ui";

import { createBillAction, type BillFormState } from "./actions";

type Frequency = "monthly" | "bimonthly" | "yearly";
type Counting = "paid_month" | "spread";
const MONTHS: Record<Frequency, number> = { monthly: 1, bimonthly: 2, yearly: 12 };
const PAYMENT_METHODS = ["", "credit_card", "cash", "bank_transfer", "other"] as const;

export type BillFormProps = {
  categories: readonly CategoryChoice[];
  payers: readonly { id: string; name: string }[];
  payerId: string;
  /** The first payment date to start with (today). */
  firstDueOn: string;
};

/**
 * Setting up a recurring bill (spec 003, AC-3.1; contracts/routes.md
 * `/money/bills/new`). How it's counted follows the frequency until the
 * person picks it themselves (every 2 months: spread over the months it
 * covers; monthly and yearly: in the month paid). A spread bill shows what
 * one payment means per month as you type.
 */
export function BillForm({ categories, payers, payerId, firstDueOn }: BillFormProps) {
  const t = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<BillFormState, FormData>(createBillAction, null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [mustOrNice, setMustOrNice] = useState<"must" | "nice">("must");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [kind, setKind] = useState<"fixed" | "variable">("fixed");
  const [counting, setCounting] = useState<Counting>("paid_month");
  const [countingChosen, setCountingChosen] = useState(false);
  const [spreadSide, setSpreadSide] = useState<"before" | "from_payment">("before");
  const [amount, setAmount] = useState<number | null>(null);
  const [amountError, setAmountError] = useState<string | undefined>();
  const [categoryMissing, setCategoryMissing] = useState(false);

  useEffect(() => {
    if (state && "done" in state) {
      toast({ message: t("bills.added"), tone: "success" });
      router.push(state.to);
    }
  }, [state, router, t]);

  function chooseFrequency(next: Frequency) {
    setFrequency(next);
    if (!countingChosen) setCounting(next === "bimonthly" ? "spread" : "paid_month");
  }

  function checkBeforeSending(event: FormEvent<HTMLFormElement>) {
    const parsed = parseShekels(String(new FormData(event.currentTarget).get("amount") ?? ""));
    const wrong = parsed.ok ? undefined : amountErrors(parsed.error);
    setAmountError(wrong);
    setCategoryMissing(categoryId === null);
    if (wrong || categoryId === null) event.preventDefault();
  }

  const months = MONTHS[frequency];
  const error = state && "error" in state ? state.error : null;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      <Input label={t("bills.name")} name="name" maxLength={60} required />
      <AmountInput
        label={t("bills.amount")}
        name="amount"
        errorMessage={(reason) => amountErrors(reason)}
        error={amountError}
        onValueChange={(value) => {
          setAmount(value);
          setAmountError(undefined);
        }}
        required
      />
      <div className="flex flex-col gap-1">
        <CategoryPicker
          legend={t("category")}
          categories={categories}
          value={categoryId}
          onChange={(id) => {
            setCategoryId(id);
            setCategoryMissing(false);
          }}
          name="categoryId"
        />
        {categoryMissing ? (
          <div role="alert">
            <Text tone="danger" variant="caption">
              {t("expense.chooseCategory")}
            </Text>
          </div>
        ) : null}
      </div>
      <SegmentedControl
        legend={t("mustOrNice")}
        options={[
          { value: "must", label: t("status.must") },
          { value: "nice", label: t("status.niceToHave") },
        ]}
        value={mustOrNice}
        onChange={setMustOrNice}
        name="isMust"
      />
      <SegmentedControl
        legend={t("bills.frequency")}
        options={(["monthly", "bimonthly", "yearly"] as const).map((value) => ({
          value,
          label: t(`bills.frequencies.${value}`),
        }))}
        value={frequency}
        onChange={chooseFrequency}
        name="frequency"
      />
      <div className="flex flex-col gap-1">
        <SegmentedControl
          legend={t("bills.kind")}
          options={(["fixed", "variable"] as const).map((value) => ({
            value,
            label: t(`bills.kinds.${value}`),
          }))}
          value={kind}
          onChange={setKind}
          name="kind"
        />
        <Text tone="muted" variant="caption">
          {t("bills.kindHint")}
        </Text>
      </div>
      <SegmentedControl
        legend={t("bills.counting")}
        options={(["paid_month", "spread"] as const).map((value) => ({
          value,
          label: t(`bills.countings.${value}`),
        }))}
        value={counting}
        onChange={(value) => {
          setCounting(value);
          setCountingChosen(true);
        }}
        name="counting"
      />
      {counting === "spread" ? (
        <SegmentedControl
          legend={t("bills.spreadSide")}
          options={(["before", "from_payment"] as const).map((value) => ({
            value,
            label: t(`bills.spreadSides.${value}`),
          }))}
          value={spreadSide}
          onChange={setSpreadSide}
          name="spreadSide"
        />
      ) : null}
      <div aria-live="polite">
        {counting === "spread" && amount !== null && months > 1 ? (
          <Text tone="muted">
            {t("bills.perMonth", {
              amount: formatMoney(amount),
              frequency: t(`bills.frequencies.${frequency}`),
              perMonth: formatMoney(Math.floor(amount / months)),
            })}
          </Text>
        ) : null}
      </div>
      <Input
        label={t("bills.firstDueOn")}
        type="date"
        name="firstDueOn"
        defaultValue={firstDueOn}
        required
      />
      <Input label={t("bills.endsOn")} type="date" name="endsOn" hint={t("bills.endsOnHint")} />
      <Select
        label={t("expense.paidBy")}
        name="payerId"
        defaultValue={payerId}
        options={payers.map((payer) => ({ value: payer.id, label: payer.name }))}
      />
      <Select
        label={t("expense.paymentMethod")}
        name="paymentMethod"
        defaultValue=""
        options={PAYMENT_METHODS.map((method) => ({
          value: method,
          label: t(`paymentMethods.${method === "" ? "none" : method}`),
        }))}
      />
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("bills.save")}
      </Button>
    </form>
  );
}
