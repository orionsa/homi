"use client";

import { useTranslations } from "next-intl";

import { Text, type TextTone, type TextVariant, type TextWeight } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

const variants: TextVariant[] = ["display", "title", "subtitle", "body", "caption", "label"];
const tones: TextTone[] = ["default", "muted", "danger", "success", "accent"];
const weights: TextWeight[] = ["regular", "medium", "bold"];

/** Text: every variant in every tone, weights, a cut line and mixed languages. */
export function TextSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="Text" name={t("components.text")}>
      {/* One row per variant (named as in code), each in every tone. Shown as
          paragraphs so the page's headings stay in order. */}
      {variants.map((variant) => (
        <GalleryRow key={variant} label={variant}>
          {tones.map((tone) => (
            <Text key={tone} as="p" variant={variant} tone={tone}>
              {t("samples.text")}
            </Text>
          ))}
        </GalleryRow>
      ))}
      <GalleryRow label={t("rows.weights")}>
        {weights.map((weight) => (
          <Text key={weight} weight={weight}>
            {t("samples.text")}
          </Text>
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.truncated")}>
        <div className="w-full min-w-0">
          <Text truncate>{t("samples.long")}</Text>
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.mixed")}>
        <Text>{t("samples.mixed")}</Text>
      </GalleryRow>
    </GallerySection>
  );
}
