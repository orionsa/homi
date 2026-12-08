"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { isolate } from "@/lib/format";
import { Button, Dialog, LogOut, Text } from "@/ui";

import { leaveHouseAction, type LeaveState } from "./actions";

/**
 * "Leave house" and its confirmation (spec 002, AC-3.9). A refusal (the last
 * admin, or the only member who signs in) shows as a message under it.
 */
export function LeaveHouse({ houseName }: { houseName: string }) {
  const t = useTranslations("profile");
  const errors = useTranslations("identityErrors");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<LeaveState>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button
        variant="danger"
        icon={LogOut}
        loading={pending}
        onClick={() => setOpen(true)}
        fullWidth
      >
        {t("leaveButton")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("leaveDialogTitle", { house: isolate(houseName) })}
        description={t("leaveDialogText")}
        confirmLabel={t("leaveConfirm")}
        cancelLabel={t("cancel")}
        tone="danger"
        onConfirm={() => startTransition(async () => setState(await leaveHouseAction()))}
      />
    </div>
  );
}
