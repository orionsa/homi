"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input, Select, Text, toast } from "@/ui";

import { saveRecurringIncomeAction, type IncomeFormState } from "../../actions";

/**
 * A recurring income's name, whose it is and its end month (spec 003,
 * AC-4.6). An end month stops it: no entry after it; entries already added
 * stay. Its amount changes from one month's entry.
 */
export function RecurringForm(props: {
  incomeId: string;
  name: string;
  owner: string;
  endsMonth: string;
  owners: readonly { value: string; label: string }[];
  months: readonly { value: string; label: string }[];
}) {
  const t = useTranslations("money");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<IncomeFormState, FormData>(
    saveRecurringIncomeAction,
    null,
  );
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("income.saved"), tone: "success" });
      router.push(state.to);
    }
  }, [state, router, t]);
  const error = state && "error" in state ? state.error : null;
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="incomeId" value={props.incomeId} />
      <input type="hidden" name="initial_memberId" value={props.owner} />
      <Input
        label={t("income.name")}
        name="name"
        defaultValue={props.name}
        maxLength={60}
        required
      />
      <Select
        label={t("income.whose")}
        name="memberId"
        defaultValue={props.owner}
        options={props.owners}
      />
      <Select
        label={t("income.endsMonth")}
        name="endsMonth"
        defaultValue={props.endsMonth}
        options={[{ value: "", label: t("income.noEnd") }, ...props.months]}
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
