"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Dialog, toast, Trash2 } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** Dialog: a default question and a danger confirmation (whose Undo shows a toast). */
export function DialogSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <GallerySection code="Dialog" name={t("components.dialog")}>
      <GalleryRow label={t("rows.openers")}>
        <Button variant="secondary" onClick={() => setLeaveOpen(true)}>
          {demo("leave")}
        </Button>
        <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
          {demo("deleteTask")}
        </Button>
      </GalleryRow>
      <Dialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={demo("leaveTitle")}
        description={demo("leaveDescription")}
        confirmLabel={demo("leaveConfirm")}
        cancelLabel={demo("stay")}
        onConfirm={() => undefined}
      />
      <Dialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="danger"
        title={demo("deleteTitle")}
        description={demo("deleteDescription")}
        confirmLabel={demo("danger")}
        cancelLabel={demo("cancel")}
        onConfirm={() =>
          toast({
            message: demo("deleted"),
            action: {
              label: demo("undo"),
              onPress: () => toast({ message: demo("restored"), tone: "success" }),
            },
          })
        }
      />
    </GallerySection>
  );
}
