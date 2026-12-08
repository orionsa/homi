"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { isolate } from "@/lib/format";
import { Button, Dialog, Text } from "@/ui";

import { restoreHouseAction, type RestoreState } from "./actions";

/** "Restore ‹house›" and its confirmation (spec 002, AC-5.3). */
export function RestoreHouse({ houseId, houseName }: { houseId: string; houseName: string }) {
  const t = useTranslations("noHouse");
  const errors = useTranslations("identityErrors");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<RestoreState>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button loading={pending} onClick={() => setOpen(true)} fullWidth>
        {t("restoreButton", { name: isolate(houseName) })}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("restoreTitle", { name: isolate(houseName) })}
        description={t("restoreDialogText")}
        confirmLabel={t("restoreConfirm")}
        cancelLabel={t("cancel")}
        onConfirm={() => startTransition(async () => setState(await restoreHouseAction(houseId)))}
      />
    </div>
  );
}
