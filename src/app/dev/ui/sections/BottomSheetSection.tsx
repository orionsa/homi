"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BottomSheet, Button, Combobox, Input, Plus, toast, type ComboboxChoice } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/**
 * BottomSheet: a quick-add form, to check focus, Escape and the slide in both
 * directions. Its tags field checks that Escape in open suggestions closes
 * only them (spec 003).
 */
export function BottomSheetSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const common = useTranslations("common");
  const money = useTranslations("money");
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<ComboboxChoice[]>([]);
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
          <Combobox
            label={money("tags")}
            options={[
              { id: "tag-trip", name: t("samples.tagTrip") },
              { id: "tag-holidays", name: t("samples.tagHolidays") },
            ]}
            value={tags}
            onChange={setTags}
            multiple
            createLabel={(name) => money("create", { name })}
            removeLabel={(name) => money("remove", { name })}
            maxLength={40}
          />
          <Button type="submit" fullWidth>
            {demo("primary")}
          </Button>
        </form>
      </BottomSheet>
    </GallerySection>
  );
}
