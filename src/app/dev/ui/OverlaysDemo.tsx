"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BottomSheet, Button, Dialog, Input, Plus, toast, Trash2 } from "@/ui";

/** Bottom sheet, both dialog tones and every toast tone in the gallery. Demo only. */
export function OverlaysDemo() {
  const t = useTranslations("home.demo");
  const common = useTranslations("common");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={Plus} onClick={() => setSheetOpen(true)}>
          {t("openSheet")}
        </Button>
        <Button variant="secondary" onClick={() => setLeaveOpen(true)}>
          {t("leave")}
        </Button>
        <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
          {t("deleteTask")}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={() => toast({ message: t("neutralMessage") })}>
          {t("toastNeutral")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: t("saved"), tone: "success" })}
        >
          {t("toastSuccess")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: t("warningMessage"), tone: "warning" })}
        >
          {t("toastWarning")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: t("dangerMessage"), tone: "danger" })}
        >
          {t("toastDanger")}
        </Button>
      </div>

      <BottomSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t("sheetTitle")}
        closeLabel={common("close")}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setSheetOpen(false);
            toast({ message: t("saved"), tone: "success" });
          }}
        >
          <Input label={t("taskName")} />
          <Button type="submit" fullWidth>
            {t("primary")}
          </Button>
        </form>
      </BottomSheet>

      <Dialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={t("leaveTitle")}
        description={t("leaveDescription")}
        confirmLabel={t("leaveConfirm")}
        cancelLabel={t("stay")}
        onConfirm={() => undefined}
      />
      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="danger"
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("danger")}
        cancelLabel={t("cancel")}
        onConfirm={() =>
          toast({
            message: t("deleted"),
            action: {
              label: t("undo"),
              onPress: () => toast({ message: t("restored"), tone: "success" }),
            },
          })
        }
      />
    </div>
  );
}
