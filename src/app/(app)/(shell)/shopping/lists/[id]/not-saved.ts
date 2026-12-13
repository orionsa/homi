"use client";

import { useTranslations } from "next-intl";

import type { ShoppingErrorCode } from "@/modules/shopping";
import { toast } from "@/ui";

/**
 * A change the server didn't save (spec 005, AC-1.7; research R11). The list
 * isn't changed either way.
 * - No answer (the connection dropped): "Not saved. Try again", and "Try
 *   again" sends the same change once more.
 * - Refused, with a reason (the list was finished meanwhile, the item is
 *   gone, the input isn't right): that reason, and no "Try again", since the
 *   same change would be refused again.
 */
export function useNotSaved() {
  const t = useTranslations("shopping");
  const errors = useTranslations("shoppingErrors");
  return (retry: () => void, code?: ShoppingErrorCode) => {
    if (code) {
      toast({ message: errors(code), tone: "danger" });
      return;
    }
    toast({
      message: t("notSaved"),
      tone: "danger",
      action: { label: t("tryAgain"), onPress: () => retry() },
    });
  };
}
