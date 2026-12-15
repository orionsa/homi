"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { amountForTyping } from "@/lib/money";
import {
  AmountInput,
  Button,
  CategoryPicker,
  SegmentedControl,
  Select,
  Text,
  toast,
  type CategoryChoice,
} from "@/ui";

import { changeBillAction, type ChangeBillState } from "../actions";

export type BillValues = {
  amount: number;
  categoryId: string;
  isMust: boolean;
  payerId: string;
  /** "" for none. */
  paymentMethod: string;
};

export type ChangeBillFormProps = {
  billId: string;
  /** The payments a change can start from, by due month, with their names. */
  payments: readonly { value: string; label: string }[];
  defaultPayment: string;
  /** "this" on a payment's own page: the change is for that payment only. */
  onlyThis?: boolean;
  values: BillValues;
  categories: readonly CategoryChoice[];
  payers: readonly { id: string; name: string }[];
};

const PAYMENT_METHODS = ["", "credit_card", "cash", "bank_transfer", "other"] as const;

/**
 * Changing a bill's amount, category, must, payer or payment method (spec
 * 003, AC-3.8; contracts/routes.md `/money/bills/[id]`): "just this one"
 * payment, or "from now on" from the chosen payment. Only what was changed
 * is sent, so an untouched former payer stays as they are.
 */
export function ChangeBillForm({
  billId,
  payments,
  defaultPayment,
  onlyThis = false,
  values,
  categories,
  payers,
}: ChangeBillFormProps) {
  const t = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<ChangeBillState, FormData>(
    changeBillAction,
    null,
  );
  const [scope, setScope] = useState<"this" | "from-now-on">(onlyThis ? "this" : "from-now-on");
  const [categoryId, setCategoryId] = useState<string | null>(values.categoryId);
  const [mustOrNice, setMustOrNice] = useState<"must" | "nice">(values.isMust ? "must" : "nice");

  // Each saved result is handled once: the effect runs again when the page
  // refreshes, and must not show the message twice.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("bills.changed"), tone: "success" });
      router.refresh();
    }
  }, [state, router, t]);

  const initial = {
    amount: amountForTyping(values.amount),
    categoryId: values.categoryId,
    isMust: values.isMust ? "must" : "nice",
    payerId: values.payerId,
    paymentMethod: values.paymentMethod,
  };
  const error = state && "error" in state ? state.error : null;
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="billId" value={billId} />
      {Object.entries(initial).map(([name, value]) => (
        <input key={name} type="hidden" name={`initial_${name}`} value={value} />
      ))}
      {onlyThis ? (
        <>
          <input type="hidden" name="dueMonth" value={defaultPayment} />
          <input type="hidden" name="scope" value="this" />
        </>
      ) : (
        <>
          <Select
            label={t("bills.payment")}
            name="dueMonth"
            defaultValue={defaultPayment}
            options={payments}
          />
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
        </>
      )}
      <AmountInput
        label={t("bills.amount")}
        name="amount"
        defaultValue={values.amount}
        errorMessage={(reason) => amountErrors(reason)}
        required
      />
      <CategoryPicker
        legend={t("category")}
        categories={categories}
        value={categoryId}
        onChange={setCategoryId}
        name="categoryId"
      />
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
      <Select
        label={t("expense.paidBy")}
        name="payerId"
        defaultValue={values.payerId}
        options={payers.map((payer) => ({ value: payer.id, label: payer.name }))}
      />
      <Select
        label={t("expense.paymentMethod")}
        name="paymentMethod"
        defaultValue={values.paymentMethod}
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
      <Button type="submit" variant="secondary" loading={pending} fullWidth>
        {t("bills.changeSave")}
      </Button>
    </form>
  );
}
