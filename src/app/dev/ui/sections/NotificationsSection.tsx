"use client";

import { useTranslations } from "next-intl";

import { NotificationBell, NotificationRow, RowList } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

// Spec 008, T007: the notification bell with no unread, 3, and 12 ("9+");
// T008: a notification row, unread and read.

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

/** NotificationRow: an unread notification and a read one. */
export function NotificationRowSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="NotificationRow" name={t("components.notificationRow")}>
      <div className="max-w-md">
        <RowList lines={false}>
          <li>
            <NotificationRow
              href="#gallery-NotificationRow"
              title={t("samples.notificationTitle")}
              body={t("samples.notificationBody")}
              when="17/12/2026 · 09:30"
              unread
              unreadLabel={t("samples.unreadMark")}
            />
          </li>
          <li>
            <NotificationRow
              href="#gallery-NotificationRow"
              title={t("samples.notificationTitle")}
              body={t("samples.notificationBody")}
              when="16/12/2026 · 18:05"
              unread={false}
              unreadLabel={t("samples.unreadMark")}
            />
          </li>
        </RowList>
      </div>
    </GallerySection>
  );
}
