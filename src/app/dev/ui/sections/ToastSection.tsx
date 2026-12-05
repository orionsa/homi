"use client";

import { useTranslations } from "next-intl";

import { Button, toast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** Toast: each tone, and one with an "Undo" button. */
export function ToastSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="Toast" name={t("components.toast")}>
      <GalleryRow label={t("rows.tones")}>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: demo("neutralMessage") })}
        >
          {demo("toastNeutral")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: demo("saved"), tone: "success" })}
        >
          {demo("toastSuccess")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: demo("warningMessage"), tone: "warning" })}
        >
          {demo("toastWarning")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => toast({ message: demo("dangerMessage"), tone: "danger" })}
        >
          {demo("toastDanger")}
        </Button>
      </GalleryRow>
      <GalleryRow label={t("rows.withAction")}>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            toast({
              message: demo("deleted"),
              action: {
                label: demo("undo"),
                onPress: () => toast({ message: demo("restored"), tone: "success" }),
              },
            })
          }
        >
          {t("samples.toastWithUndo")}
        </Button>
      </GalleryRow>
    </GallerySection>
  );
}
