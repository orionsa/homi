"use client";

import { useTranslations } from "next-intl";

import { Card, Text, toast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** Card: static with each padding, and pressable (a button, with a focus ring). */
export function CardSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="Card" name={t("components.card")}>
      <Card>
        <Text>{demo("card")}</Text>
      </Card>
      <GalleryRow label={t("rows.padding")}>
        <Card padding="sm">
          <Text>{t("samples.cardSmall")}</Text>
        </Card>
        <Card padding="md">
          <Text>{t("samples.cardMedium")}</Text>
        </Card>
        <Card padding="lg">
          <Text>{t("samples.cardLarge")}</Text>
        </Card>
      </GalleryRow>
      <GalleryRow label={t("rows.pressable")}>
        <Card onPress={() => toast({ message: t("samples.cardPressed") })}>
          <Text as="span">{t("samples.appointment")}</Text>
        </Card>
      </GalleryRow>
    </GallerySection>
  );
}
