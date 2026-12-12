"use client";

import { useTranslations } from "next-intl";

import {
  ArrowLeft,
  Button,
  Eye,
  EyeOff,
  IconButton,
  Plus,
  type ButtonSize,
  type ButtonVariant,
} from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

const sizes: { size: ButtonSize; label: "rows.small" | "rows.medium" | "rows.large" }[] = [
  { size: "sm", label: "rows.small" },
  { size: "md", label: "rows.medium" },
  { size: "lg", label: "rows.large" },
];

/** Each variant with the kind of action it's for. */
const variants: { variant: ButtonVariant; text: "primary" | "secondary" | "ghost" | "danger" }[] = [
  { variant: "primary", text: "primary" },
  { variant: "secondary", text: "secondary" },
  { variant: "ghost", text: "ghost" },
  { variant: "danger", text: "danger" },
];

/** Button: every variant in every size, loading, disabled, with an icon, as a link, wrapping, full width. */
export function ButtonSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="Button" name={t("components.button")}>
      {sizes.map(({ size, label }) => (
        <GalleryRow key={size} label={t(label)}>
          {variants.map(({ variant, text }) => (
            <Button key={variant} variant={variant} size={size}>
              {demo(text)}
            </Button>
          ))}
        </GalleryRow>
      ))}
      <GalleryRow label={t("rows.loading")}>
        <Button variant="primary" loading>
          {demo("primary")}
        </Button>
        <Button variant="secondary" loading>
          {demo("secondary")}
        </Button>
      </GalleryRow>
      <GalleryRow label={t("rows.disabled")}>
        {variants.map(({ variant, text }) => (
          <Button key={variant} variant={variant} disabled>
            {demo(text)}
          </Button>
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.withIcon")}>
        <Button variant="primary" icon={Plus}>
          {t("samples.add")}
        </Button>
        {/* The arrow points the way back: right in Hebrew, left in English. */}
        <Button variant="secondary" icon={ArrowLeft}>
          {demo("back")}
        </Button>
      </GalleryRow>
      <GalleryRow label={t("rows.link")}>
        <Button variant="secondary" href="#gallery-top">
          {t("samples.toTop")}
        </Button>
      </GalleryRow>
      {/* `wrap`: a typed name goes onto more lines and the buttons stay beside it
          (money's categories; the eye hides, the open eye shows again). */}
      <GalleryRow label={t("rows.wrap")}>
        <div className="flex w-64 items-center gap-1">
          <Button variant="ghost" href="#gallery-top" wrap>
            {t("samples.longCategory")}
          </Button>
          <IconButton
            icon={EyeOff}
            label={t("samples.hideCategory", { name: t("samples.longCategory") })}
          />
          <IconButton
            icon={Eye}
            label={t("samples.showCategory", { name: t("samples.longCategory") })}
          />
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.fullWidth")}>
        <Button variant="primary" fullWidth>
          {demo("primary")}
        </Button>
      </GalleryRow>
    </GallerySection>
  );
}
