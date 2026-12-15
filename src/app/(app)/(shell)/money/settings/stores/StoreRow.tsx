"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useTransition } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Chip, Input, toast } from "@/ui";

import { renameStoreAction, setStoreHiddenAction, type StoreFormState } from "./actions";

/** One store: rename it, hide it or show it again (spec 003, AC-7.6). */
export function StoreRow({
  storeId,
  name,
  hidden,
}: {
  storeId: string;
  name: string;
  hidden: boolean;
}) {
  const t = useTranslations("money.storesPage");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<StoreFormState, FormData>(
    renameStoreAction,
    null,
  );
  const [hiding, startHiding] = useTransition();
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("renamed"), tone: "success" });
      router.refresh();
    }
  }, [state, router, t]);
  const error = state && "error" in state ? state.error : null;
  return (
    // On a computer the name, Rename and Hide share one line (spec 006, AC-2.4).
    <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:gap-4">
      <form
        action={action}
        onSubmit={(event) => sendKeepingValues(event, action)}
        className="flex min-w-0 items-end gap-2 lg:flex-1"
      >
        <input type="hidden" name="storeId" value={storeId} />
        <div className="min-w-0 flex-1">
          <Input
            label={t("name")}
            name="name"
            defaultValue={name}
            maxLength={40}
            required
            error={error ? errors(error.code, { remaining: "" }) : undefined}
          />
        </div>
        <Button type="submit" variant="secondary" loading={pending}>
          {t("rename")}
        </Button>
      </form>
      <div className="flex min-h-11 items-center gap-2">
        {hidden ? <Chip tone="neutral">{t("hidden")}</Chip> : null}
        <Button
          size="sm"
          variant="ghost"
          loading={hiding}
          onClick={() =>
            startHiding(async () => {
              const result = await setStoreHiddenAction(storeId, !hidden);
              if (result)
                toast({ message: errors(result.error.code, { remaining: "" }), tone: "danger" });
              else router.refresh();
            })
          }
        >
          {hidden ? t("show", { name }) : t("hide", { name })}
        </Button>
      </div>
    </div>
  );
}
