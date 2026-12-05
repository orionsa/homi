"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Checkbox } from "@/ui";

/** Checkboxes in the gallery: normal, large (shopping mode) and disabled. Demo only. */
export function CheckboxDemo() {
  const t = useTranslations("home.demo");
  const [milk, setMilk] = useState(true);
  const [bread, setBread] = useState(false);
  return (
    <div className="flex flex-col">
      <Checkbox checked={milk} onCheckedChange={setMilk} label={t("milk")} />
      <Checkbox checked={bread} onCheckedChange={setBread} label={t("bread")} size="lg" />
      <Checkbox checked={false} label={t("eggs")} disabled />
    </div>
  );
}
