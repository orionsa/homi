"use client";

import { useTranslations } from "next-intl";

import { Button, toast, updateToast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** Toast: each tone, and one with an "Undo" button. */
export function ToastSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const common = useTranslations("common");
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
      <GalleryRow label={t("rows.undoProgress")}>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            toast({
              message: demo("deleted"),
              action: {
                label: demo("undo"),
                pendingLabel: common("undoing"),
                // A slow undo (10 seconds), longer than the toast's own 8, like
                // a real one on a very slow connection: it must stay open.
                onPress: async (id) => {
                  await new Promise((resolve) => setTimeout(resolve, 10_000));
                  updateToast(id, { message: common("undone"), tone: "success" });
                },
              },
            })
          }
        >
          {t("samples.undoWithProgress")}
        </Button>
      </GalleryRow>
    </GallerySection>
  );
}
