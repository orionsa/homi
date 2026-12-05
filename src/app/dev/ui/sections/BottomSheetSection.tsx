"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BottomSheet, Button, Input, Plus, toast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** BottomSheet: a quick-add form, to check focus, Escape and the slide in both directions. */
export function BottomSheetSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <GallerySection code="BottomSheet" name={t("components.bottomSheet")}>
      <GalleryRow label={t("rows.openers")}>
        <Button variant="secondary" icon={Plus} onClick={() => setOpen(true)}>
          {demo("openSheet")}
        </Button>
      </GalleryRow>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={demo("sheetTitle")}
        closeLabel={common("close")}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            toast({ message: demo("saved"), tone: "success" });
          }}
        >
          <Input label={demo("taskName")} />
          <Button type="submit" fullWidth>
            {demo("primary")}
          </Button>
        </form>
      </BottomSheet>
    </GallerySection>
  );
}
