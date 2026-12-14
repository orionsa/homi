"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { isolate } from "@/lib/format";
import { Button, toast } from "@/ui";

import { useNotSaved } from "../lists/[id]/not-saved";
import { restoreListAction } from "./actions";

/** "Restore" on a deleted list (spec 005, AC-3.6, AC-4.4). */
export function RestoreListButton({ listId, name }: { listId: string; name: string }) {
  const t = useTranslations("shopping.settings");
  const notSaved = useNotSaved();
  const [pending, startTransition] = useTransition();
  const restore = () =>
    startTransition(async () => {
      try {
        const result = await restoreListAction(listId);
        if (!result) {
          toast({ message: t("restored", { name: isolate(name) }), tone: "success" });
        } else if (result.error.code === "name-taken") {
          // Its name is another list's now: rename that one first (decisions-for-you, T014).
          toast({ message: t("restoreNameTaken", { name: isolate(name) }), tone: "danger" });
        } else notSaved(restore, result.error.code);
      } catch {
        notSaved(restore);
      }
    });
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      aria-label={t("restoreName", { name })}
      onClick={restore}
    >
      {t("restore")}
    </Button>
  );
}
