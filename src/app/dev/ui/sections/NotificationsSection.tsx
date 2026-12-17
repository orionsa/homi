"use client";

import { useTranslations } from "next-intl";

import { NotificationBell } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

// Spec 008, T007: the notification bell with no unread, 3, and 12 ("9+").

/** NotificationBell: no unread notifications, 3, and more than 9. */
export function NotificationBellSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="NotificationBell" name={t("components.notificationBell")}>
      <GalleryRow label={t("rows.unreadCounts")}>
        {[0, 3, 12].map((count) => (
          <NotificationBell
            key={count}
            href="#gallery-NotificationBell"
            count={count}
            label={t("samples.unread", { count })}
          />
        ))}
      </GalleryRow>
    </GallerySection>
  );
}
