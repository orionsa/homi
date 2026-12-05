"use client";

import { useTranslations } from "next-intl";

import { Loader } from "@/ui";

import { GallerySection } from "./GallerySection";

/** Loader: the Homi mark drawing itself, as shown while a screen loads. */
export function LoaderSection() {
  const t = useTranslations("gallery");
  const common = useTranslations("common");
  return (
    <GallerySection code="Loader" name={t("components.loader")}>
      <Loader label={common("loading")} />
    </GallerySection>
  );
}
