"use client";

import { useTranslations } from "next-intl";

import { Input, TextArea } from "@/ui";

import { GallerySection, GalleryRow } from "./GallerySection";

/** Input: empty with a hint and "₪", filled, with an error, and disabled; TextArea for several lines. */
export function InputSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="Input" name={t("components.input")}>
      <GalleryRow label={t("rows.states")}>
        <div className="flex w-full flex-col gap-4">
          <Input
            label={demo("amountLabel")}
            hint={demo("amountHint")}
            startAdornment="₪"
            inputMode="decimal"
          />
          <Input label={t("samples.name")} defaultValue={t("samples.nameValue")} />
          <Input
            label={t("samples.email")}
            type="email"
            defaultValue="dana@"
            error={t("samples.emailError")}
          />
          <Input label={t("samples.house")} defaultValue={t("samples.houseValue")} disabled />
          <TextArea label={t("samples.note")} hint={t("samples.noteHint")} maxLength={2000} />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
