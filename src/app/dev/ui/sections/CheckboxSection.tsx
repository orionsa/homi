"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Checkbox } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** Checkbox: ticked, not ticked, large (shopping mode) and disabled. */
export function CheckboxSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const [milk, setMilk] = useState(true);
  const [bread, setBread] = useState(false);
  return (
    <GallerySection code="Checkbox" name={t("components.checkbox")}>
      <GalleryRow label={t("rows.checkboxes")}>
        <div className="flex flex-col">
          <Checkbox checked={milk} onCheckedChange={setMilk} label={demo("milk")} />
          <Checkbox checked={bread} onCheckedChange={setBread} label={demo("bread")} size="lg" />
          <Checkbox checked={false} label={demo("eggs")} disabled />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
