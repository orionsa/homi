"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { isolate } from "@/lib/format";
import { Button, toast, Trash2, updateToast } from "@/ui";

import { restoreListAction } from "../../../settings/actions";
import { useNotSaved } from "../not-saved";
import { deleteListAction } from "./actions";

/**
 * "Delete list" on a recurring list other than Supermarket (spec 005,
 * AC-3.6): the list goes with its current list and regular items, a message
 * offers "Undo", and Shopping settings' "Deleted" has it later.
 */
export function DeleteListButton({ listId, name }: { listId: string; name: string }) {
  const t = useTranslations("shopping");
  const common = useTranslations("common");
  const errors = useTranslations("shoppingErrors");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [busy, setBusy] = useState(false);

  async function undo(toastId: number) {
    try {
      const result = await restoreListAction(listId);
      const message = result
        ? result.error.code === "name-taken"
          ? t("settings.restoreNameTaken", { name: isolate(name) })
          : errors(result.error.code)
        : t("listSettings.deletedBack", { name: isolate(name) });
      updateToast(toastId, { message, tone: result ? "danger" : "success", action: undefined });
      if (!result) router.refresh();
    } catch {
      updateToast(toastId, {
        message: t("notSaved"),
        tone: "danger",
        action: { label: t("tryAgain"), pendingLabel: common("undoing"), onPress: undo },
      });
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const result = await deleteListAction(listId);
      if (result) {
        notSaved(() => void remove(), result.error.code);
        setBusy(false);
        return;
      }
      toast({
        message: t("listSettings.deleted", { name: isolate(name) }),
        action: { label: t("undo"), pendingLabel: common("undoing"), onPress: undo },
      });
      router.push("/shopping");
    } catch {
      notSaved(() => void remove());
      setBusy(false);
    }
  }

  return (
    <div>
      <Button variant="danger" icon={Trash2} loading={busy} onClick={() => void remove()}>
        {t("listSettings.deleteList")}
      </Button>
    </div>
  );
}
