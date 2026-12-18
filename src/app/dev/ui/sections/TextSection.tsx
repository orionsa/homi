"use client";

import { useTranslations } from "next-intl";

import { Text, TextLink, type TextTone, type TextVariant, type TextWeight } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

const variants: TextVariant[] = ["display", "title", "subtitle", "body", "caption", "label"];
const tones: TextTone[] = ["default", "muted", "danger", "success", "accent"];
const weights: TextWeight[] = ["regular", "medium", "bold"];

/**
 * Names as a person might type them, in both languages whatever the page's
 * language: sample data, like sample-people.ts, so not in the message files.
 */
const typedNames = [
  "שם בית ארוך למדי שהוקלד בעברית, כדי לבדוק שהוא נחתך בסוף שלו",
  "A rather long house name typed in English, to check it is cut at its own end",
];

/** Text: every variant in every tone, weights, a cut line, typed text in the other language and mixed languages. */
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
      {/* Typed names in both languages: each keeps its own word order and is
          cut at its own end, while still starting at the line's start. */}
      <GalleryRow label={t("rows.userText")}>
        <div className="w-full min-w-0">
          {typedNames.map((name) => (
            <Text key={name} truncate userText>
              {name}
            </Text>
          ))}
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.mixed")}>
        <Text>{t("samples.mixed")}</Text>
      </GalleryRow>
      {/* TextLink (spec 009): text that is a link, inline and as a row. */}
      <GalleryRow label={t("rows.link")}>
        <TextLink href="/dev/ui">{t("samples.text")}</TextLink>
        <div className="w-full">
          <TextLink href="/dev/ui" variant="row">
            {t("samples.text")}
          </TextLink>
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
