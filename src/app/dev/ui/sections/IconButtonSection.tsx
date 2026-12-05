"use client";

import { useTranslations } from "next-intl";

import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  IconButton,
  Plus,
  type IconButtonSize,
  type IconButtonVariant,
} from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

const variants: IconButtonVariant[] = ["primary", "secondary", "ghost"];
const sizes: IconButtonSize[] = ["sm", "md", "lg"];

/** IconButton: variants, sizes, disabled, and directional icons that flip in Hebrew. */
export function IconButtonSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="IconButton" name={t("components.iconButton")}>
      <GalleryRow label={t("rows.variants")}>
        {variants.map((variant) => (
          <IconButton key={variant} icon={Plus} label={t("samples.add")} variant={variant} />
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.sizes")}>
        {sizes.map((size) => (
          <IconButton
            key={size}
            icon={Plus}
            label={t("samples.add")}
            variant="secondary"
            size={size}
          />
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.disabled")}>
        <IconButton icon={Plus} label={t("samples.add")} variant="primary" disabled />
        <IconButton icon={Plus} label={t("samples.add")} variant="secondary" disabled />
      </GalleryRow>
      <GalleryRow label={t("rows.directional")}>
        <IconButton icon={ChevronLeft} label={t("samples.previousMonth")} variant="ghost" />
        <IconButton icon={ChevronRight} label={t("samples.nextMonth")} variant="ghost" />
        <IconButton icon={ArrowRight} label={demo("next")} variant="primary" />
      </GalleryRow>
    </GallerySection>
  );
}
