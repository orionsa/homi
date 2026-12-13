"use client";

import { useTranslations } from "next-intl";

import type { ShoppingErrorCode } from "@/modules/shopping";
import { toast } from "@/ui";

/**
 * "Not saved. Try again" (spec 005, AC-1.7; research R11): a change that the
 * server didn't save, because there was no answer or it was refused. The list
 * isn't changed; "Try again" sends the same change once more. A refusal with
 * its own reason (an item already finished, a name taken) says that instead.
 */
export function useNotSaved() {
  const t = useTranslations("shopping");
  const errors = useTranslations("shoppingErrors");
  return (retry: () => void, code?: ShoppingErrorCode) => {
    const reason = code && code !== "not-allowed" ? errors(code) : null;
    toast({
      message: reason ? `${t("notSaved")} ${reason}` : t("notSaved"),
      tone: "danger",
      action: { label: t("tryAgain"), onPress: () => retry() },
    });
  };
}
