"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { parseShekels } from "@/lib/money";
import { AmountInput, Button, Card, Input, Select, Text, toast } from "@/ui";

import type { NextStep } from "../next-step";
import { saveMoneyBasicsAction, type MoneyBasicsState } from "./actions";
import { COMMON_BILLS } from "./common-bills";

/**
 * "Money basics" (spec 003, AC-8.2): a monthly contribution per adult, and
 * the common bills with their suggested settings, which can be changed.
 * Only filled-in lines are saved.
 */
export function MoneyBasicsForm({
  adults,
  categoryIds,
  firstDueOn,
  next,
}: {
  adults: readonly { id: string; name: string }[];
  /** The house's "housing" and "bills" categories. */
  categoryIds: { housing: string; bills: string };
  /**
   * The suggested first payment date: the 10th of this month, so the bills
   * count in the month the house starts using money (after the 10th, this
   * month's payment waits on "Bills waiting for you").
   */
  firstDueOn: string;
  /** Where to go after saving: "Shopping" or home (next-step.ts). */
  next: NextStep;
}) {
  const t = useTranslations("setup.money");
  const money = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<MoneyBasicsState, FormData>(
    saveMoneyBasicsAction,
    null,
  );
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("saved"), tone: "success" });
      router.push(next);
    }
  }, [state, router, t, next]);

  function checkBeforeSending(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const found: Record<string, string> = {};
    const check = (key: string, typed: string) => {
      if (typed.trim() === "") return;
      const parsed = parseShekels(typed);
      if (!parsed.ok) found[key] = amountErrors(parsed.error);
    };
    data.getAll("contributionAmount").forEach((typed, index) => check(`c${index}`, String(typed)));
    for (const bill of COMMON_BILLS) check(bill.key, String(data.get(`${bill.key}-amount`) ?? ""));
    setWrong(found);
    if (Object.keys(found).length > 0) {
      event.preventDefault();
      return;
    }
    sendKeepingValues(event, action);
  }

  const error = state && "error" in state ? state.error : null;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      <Card as="section" labelledBy="basics-contributions">
        <div className="flex flex-col gap-4">
          <Text variant="subtitle" as="h2" id="basics-contributions">
            {t("contributionsTitle")}
          </Text>
          <Text tone="muted">{t("contributionsText")}</Text>
          {adults.map((adult, index) => (
            <div key={adult.id}>
              <input type="hidden" name="contributionMember" value={adult.id} />
              <input
                type="hidden"
                name="contributionName"
                value={t("contributionName", { name: adult.name })}
              />
              <AmountInput
                label={t("contribution", { name: adult.name })}
                name="contributionAmount"
                errorMessage={(reason) => amountErrors(reason)}
                error={wrong[`c${index}`]}
              />
            </div>
          ))}
        </div>
      </Card>
      <Card as="section" labelledBy="basics-bills">
        <div className="flex flex-col gap-6">
          <Text variant="subtitle" as="h2" id="basics-bills">
            {t("billsTitle")}
          </Text>
          <Text tone="muted">{t("billsText")}</Text>
          {COMMON_BILLS.map((bill) => {
            const name = t(`bills.${bill.key}`);
            return (
              <fieldset key={bill.key} className="flex flex-col gap-3">
                <legend className="mb-1 text-start text-label font-medium text-foreground">
                  {name}
                </legend>
                <input type="hidden" name={`${bill.key}-name`} value={name} />
                <input
                  type="hidden"
                  name={`${bill.key}-categoryId`}
                  value={categoryIds[bill.category]}
                />
                <AmountInput
                  label={money("bills.amount")}
                  name={`${bill.key}-amount`}
                  errorMessage={(reason) => amountErrors(reason)}
                  error={wrong[bill.key]}
                />
                <Select
                  label={t("frequency", { name })}
                  name={`${bill.key}-frequency`}
                  defaultValue={bill.frequency}
                  options={(["monthly", "bimonthly", "yearly"] as const).map((value) => ({
                    value,
                    label: money(`bills.frequencies.${value}`),
                  }))}
                />
                <Select
                  label={t("kind", { name })}
                  name={`${bill.key}-kind`}
                  defaultValue={bill.isFixed ? "fixed" : "variable"}
                  options={(["fixed", "variable"] as const).map((value) => ({
                    value,
                    label: money(`bills.kinds.${value}`),
                  }))}
                />
                <Input
                  label={t("firstDueOn", { name })}
                  type="date"
                  name={`${bill.key}-firstDueOn`}
                  defaultValue={firstDueOn}
                />
              </fieldset>
            );
          })}
        </div>
      </Card>
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
    </form>
  );
}
