import { getTranslations } from "next-intl/server";

import { qrCode } from "@/lib/qr";
import { QrCode } from "@/ui";

import { GallerySection } from "./GallerySection";

/** QrCode (spec 016): a made-up address, as Profile → Telegram shows on a computer. */
export async function QrCodeSection() {
  const t = await getTranslations("gallery");
  const assistant = await getTranslations("assistant.profile");
  const { path, size } = qrCode("https://example.com/made-up");
  return (
    <GallerySection code="QrCode" name={t("components.qrCode")}>
      <QrCode path={path} size={size} label={assistant("qrLabel")} />
    </GallerySection>
  );
}
