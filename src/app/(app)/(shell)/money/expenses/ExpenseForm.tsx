"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { amountForTyping, parseShekels } from "@/lib/money";
import {
  AmountInput,
  Button,
  type CategoryChoice,
  CategoryPicker,
  Checkbox,
  Combobox,
  type ComboboxChoice,
  HeroPanel,
  Input,
  SegmentedControl,
  Select,
  Text,
  toast,
} from "@/ui";
import { isolate } from "@/lib/format";

import { saveExpenseAction, type ExpenseFormState } from "./actions";

export type ExpenseFormValues = {
  /** In agorot; none for a new expense. */
  amount?: number;
  categoryId: string | null;
  isMust: boolean;
  paidOn: string;
  paidBy: string;
  /** "" for no payment method. */
  paymentMethod: string;
  description: string;
  forWhom: string[];
  /** Its tags (User Story 6). */
  tags: { id: string; name: string }[];
  /** Where it was bought (User Story 7), or null. */
  store: { id: string; name: string } | null;
};

export type ExpenseFormProps = {
  /** The expense being changed; none when adding one. */
  expenseId?: string;
  /**
   * The task it's for, from "Did this cost anything?" (spec 007, AC-8.3).
   * The save checks it again and links the expense to it; a made-up id is
   * ignored there, so this field can't create a link by itself.
   */
  taskId?: string;
  /** Visible categories, in the house's order (plus the expense's own, if it was hidden since). */
  categories: readonly CategoryChoice[];
  /** Who can have paid: the house's adults and admins (plus a former payer, to keep them). */
  payers: readonly { id: string; name: string }[];
  /** The house's stores that aren't hidden, to suggest while typing (AC-7.6). */
  storeOptions: readonly { id: string; name: string }[];
  /** The house's unarchived tags, to suggest while typing (AC-6.1). */
  tagOptions: readonly { id: string; name: string }[];
  /** Who it can be for: every active member, kids included. */
  members: readonly { id: string; name: string }[];
  values: ExpenseFormValues;
  /** Where to go after saving (a same-site path). */
  back: string;
  /** Show "More details" open from the start (editing). */
  detailsOpen?: boolean;
  /**
   * The expense came from a recurring bill: changing its amount, category,
   * must, payer or payment method asks "just this one" or "from now on"
   * (AC-1.8).
   */
  fromBill?: boolean;
};

const PAYMENT_METHODS = ["", "credit_card", "cash", "bank_transfer", "other"] as const;

/**
 * An expense's form (spec 003, AC-1.1–1.4, AC-1.6; research R13).
 *
 * Quick add first: the amount (focused, decimal keypad), the category grid,
 * must or nice-to-have, then the description and tags, both optional but
 * always shown (the owner, 2026-12-19: almost every expense has a
 * description), Save. "More details" opens the rest on the same page: date,
 * payer, payment method, store and for whom. The details are only hidden
 * while closed, never removed, so nothing typed is lost.
 */
export function ExpenseForm({
  expenseId,
  taskId,
  categories,
  payers,
  members,
  tagOptions,
  storeOptions,
  values,
  back,
  detailsOpen = false,
  fromBill = false,
}: ExpenseFormProps) {
  const t = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<ExpenseFormState, FormData>(
    saveExpenseAction,
    null,
  );
  const [categoryId, setCategoryId] = useState<string | null>(values.categoryId);
  const [mustOrNice, setMustOrNice] = useState<"must" | "nice">(values.isMust ? "must" : "nice");
  const [open, setOpen] = useState(detailsOpen);
  const [forWhom, setForWhom] = useState<string[]>(values.forWhom);
  const [tags, setTags] = useState<ComboboxChoice[]>(values.tags);
  const [store, setStore] = useState<ComboboxChoice[]>(values.store ? [values.store] : []);
  const [amountError, setAmountError] = useState<string | undefined>();
  const [amount, setAmount] = useState<number | null>(values.amount ?? null);
  const [payer, setPayer] = useState(values.paidBy);
  const [method, setMethod] = useState(values.paymentMethod);
  const [scope, setScope] = useState<"this" | "from-now-on">("this");
  const [categoryMissing, setCategoryMissing] = useState(false);

  // Each saved result is handled once: the effect runs again when the page
  // refreshes, and must not show the message twice.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t(`expense.${state.done}`), tone: "success" });
      router.push(state.to);
    }
  }, [state, router, t]);

  function checkBeforeSending(event: FormEvent<HTMLFormElement>) {
    const typed = String(new FormData(event.currentTarget).get("amount") ?? "");
    const parsed = parseShekels(typed);
    const amountWrong = parsed.ok ? undefined : amountErrors(parsed.error);
    setAmountError(amountWrong);
    setCategoryMissing(categoryId === null);
    if (amountWrong || categoryId === null) {
      event.preventDefault();
      return;
    }
    sendKeepingValues(event, action);
  }

  const error = state && "error" in state ? state.error : null;
  // AC-1.8: only these changes reach the bill.
  const billFieldsChanged =
    amount !== (values.amount ?? null) ||
    categoryId !== values.categoryId ||
    (mustOrNice === "must") !== values.isMust ||
    payer !== values.paidBy ||
    method !== values.paymentMethod;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      {expenseId ? (
        <>
          <input type="hidden" name="expenseId" value={expenseId} />
          {/* What the form showed, so only real changes are sent (AC-1.8). */}
          <input type="hidden" name="initial_sent" value="yes" />
          <input
            type="hidden"
            name="initial_amount"
            value={values.amount === undefined ? "" : amountForTyping(values.amount)}
          />
          <input type="hidden" name="initial_categoryId" value={values.categoryId ?? ""} />
          <input type="hidden" name="initial_isMust" value={values.isMust ? "must" : "nice"} />
          <input type="hidden" name="initial_paidBy" value={values.paidBy} />
          <input type="hidden" name="initial_paymentMethod" value={values.paymentMethod} />
        </>
      ) : null}
      <input type="hidden" name="back" value={back} />
      {taskId && !expenseId ? <input type="hidden" name="taskId" value={taskId} /> : null}
      {/* Spec 012 (AC-3.9): on the look's own colour; only the colours change. */}
      <HeroPanel>
        <AmountInput
          label={t("amount")}
          name="amount"
          defaultValue={values.amount}
          errorMessage={(reason) => amountErrors(reason)}
          error={amountError}
          onValueChange={(value) => {
            setAmount(value);
            setAmountError(undefined);
          }}
          required
          autoFocus={!expenseId}
        />
      </HeroPanel>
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

      {/* Optional, but on almost every expense: always shown (owner, 2026-12-19). */}
      <Input
        label={t("expense.description")}
        name="description"
        defaultValue={values.description}
        maxLength={200}
        hint={t("expense.descriptionHint")}
      />
      <Combobox
        label={t("tags")}
        options={tagOptions}
        value={tags}
        onChange={setTags}
        multiple
        createLabel={(name) => t("create", { name: isolate(name) })}
        removeLabel={(name) => t("remove", { name })}
        maxLength={40}
        name="tags"
      />
      <input type="hidden" name="tagsSent" value="yes" />
      <div>
        <Button
          variant="ghost"
          onClick={() => setOpen((was) => !was)}
          expanded={open}
          controls="expense-details"
        >
          {open ? t("expense.fewerDetails") : t("expense.moreDetails")}
        </Button>
      </div>
      <div id="expense-details" hidden={!open} className="flex flex-col gap-6">
        <Input label={t("expense.date")} type="date" name="paidOn" defaultValue={values.paidOn} />
        <Select
          label={t("expense.paidBy")}
          name="paidBy"
          onChange={(event) => setPayer(event.target.value)}
          defaultValue={values.paidBy}
          options={payers.map((payer) => ({ value: payer.id, label: payer.name }))}
        />
        <Select
          label={t("expense.paymentMethod")}
          name="paymentMethod"
          onChange={(event) => setMethod(event.target.value)}
          defaultValue={values.paymentMethod}
          options={PAYMENT_METHODS.map((method) => ({
            value: method,
            label: t(`paymentMethods.${method === "" ? "none" : method}`),
          }))}
        />
        <Combobox
          label={t("store")}
          options={storeOptions}
          value={store}
          onChange={setStore}
          createLabel={(name) => t("create", { name: isolate(name) })}
          removeLabel={(name) => t("remove", { name })}
          maxLength={40}
          name="store"
        />
        <input type="hidden" name="storeSent" value="yes" />
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-start text-label font-medium text-foreground">
            {t("expense.forWhom")}
          </legend>
          <Text tone="muted" variant="caption">
            {t("expense.forWhomHint")}
          </Text>
          {members.map((member) => (
            <Checkbox
              key={member.id}
              label={member.name}
              checked={forWhom.includes(member.id)}
              onCheckedChange={(checked) =>
                setForWhom((was) =>
                  checked ? [...was, member.id] : was.filter((id) => id !== member.id),
                )
              }
            />
          ))}
          {forWhom.map((id) => (
            <input key={id} type="hidden" name="forWhom" value={id} />
          ))}
          <input type="hidden" name="forWhomSent" value="yes" />
        </fieldset>
      </div>

      {error ? (
        <div role="alert">
          <Text tone="danger">
            {errors(error.code, { remaining: String(error.remaining ?? "") })}
          </Text>
        </div>
      ) : null}
      {fromBill && billFieldsChanged ? (
        <div className="flex flex-col gap-1">
          <Text tone="muted">{t("expense.scopeHint")}</Text>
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
      <Button type="submit" loading={pending} fullWidth>
        {t("expense.save")}
      </Button>
    </form>
  );
}
