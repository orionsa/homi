"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input, Text, toast } from "@/ui";

import { stopBillAction, type ChangeBillState } from "../actions";

/** "Stop the bill" (spec 003, AC-3.9): its end date, or none. */
export function StopBill({ billId, endsOn }: { billId: string; endsOn: string | null }) {
  const t = useTranslations("money");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<ChangeBillState, FormData>(stopBillAction, null);
  // Each saved result is handled once: the effect runs again when the page
  // refreshes, and must not show the message twice.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("bills.stopped"), tone: "success" });
      router.refresh();
    }
  }, [state, router, t]);
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="billId" value={billId} />
      <Text tone="muted">{t("bills.stopText")}</Text>
      <Input label={t("bills.endsOn")} type="date" name="endsOn" defaultValue={endsOn ?? ""} />
      {state && "error" in state ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button type="submit" variant="secondary" loading={pending}>
        {t("bills.stopSave")}
      </Button>
    </form>
  );
}
