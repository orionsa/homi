"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { formatMoney } from "@/lib/format";
import { parseShekels } from "@/lib/money";
import { addMonths, isDay, lastDayOf } from "@/lib/months";
import {
  AmountInput,
  Button,
  CategoryPicker,
  Checkbox,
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
  /** Today in the house's time zone. */
  today: string;
};

/**
 * How many payments are already due when the first payment date is in the
 * past (edge case): one every 1, 2 or 12 months from it, up to today (and
 * the end date), each on the first date's day or the month's last day.
 */
function pastPayments(firstDueOn: string, endsOn: string, step: number, today: string): number {
  if (!isDay(firstDueOn) || firstDueOn > today) return 0;
  const day = Number(firstDueOn.slice(8, 10));
  let count = 0;
  for (let month = firstDueOn.slice(0, 7); count < 1200; month = addMonths(month, step)) {
    const last = lastDayOf(month);
    const dueOn = day >= Number(last.slice(8, 10)) ? last : `${month}-${firstDueOn.slice(8, 10)}`;
    if (dueOn > today || (isDay(endsOn) && dueOn > endsOn)) break;
    count += 1;
  }
  return count;
}

/**
 * Setting up a recurring bill (spec 003, AC-3.1; contracts/routes.md
 * `/money/bills/new`). How it's counted follows the frequency until the
 * person picks it themselves (every 2 months: spread over the months it
 * covers; monthly and yearly: in the month paid). A spread bill shows what
 * one payment means per month as you type.
 */
export function BillForm({ categories, payers, payerId, firstDueOn, today }: BillFormProps) {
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
  const [firstDue, setFirstDue] = useState(firstDueOn);
  const [endsOn, setEndsOn] = useState("");
  const [markAllPaid, setMarkAllPaid] = useState(false);

  // Each saved result is handled once: the effect runs again when the page
  // refreshes, and must not show the message twice.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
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
    if (wrong || categoryId === null) {
      event.preventDefault();
      return;
    }
    sendKeepingValues(event, action);
  }

  const months = MONTHS[frequency];
  const past = pastPayments(firstDue, endsOn, months, today);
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
        onChange={(event) => setFirstDue(event.target.value)}
        required
      />
      <Input
        label={t("bills.endsOn")}
        type="date"
        name="endsOn"
        hint={t("bills.endsOnHint")}
        onChange={(event) => setEndsOn(event.target.value)}
      />
      {past > 0 && firstDue < today ? (
        <div className="flex flex-col gap-1" aria-live="polite">
          <Text tone="muted">{t("bills.pastPeriods", { count: past })}</Text>
          <Checkbox
            label={t("bills.markAllPaid")}
            checked={markAllPaid}
            onCheckedChange={setMarkAllPaid}
          />
          {markAllPaid ? <input type="hidden" name="markAllPaid" value="yes" /> : null}
        </div>
      ) : null}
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
