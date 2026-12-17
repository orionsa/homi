import { formatDate } from "@/lib/format";
import { localDayAndTime } from "@/lib/zoned-time";

/**
 * Where a row opens (AC-2.4): its link with `?n=<id>`, the way a phone
 * notification opens it, so the frame marks it read on arrival (AC-2.6), and
 * `from=notification`, so a task's page shows its buttons first (AC-3.9).
 */
export function openedHref(link: string, id: string): string {
  const url = new URL(link, "https://homi.invalid");
  url.searchParams.set("from", "notification");
  url.searchParams.set("n", id);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** When it happened, on the house's clocks: "17/12/2026 · 09:30". */
export function notificationWhen(createdAt: Date, timeZone: string): string {
  return `${formatDate(createdAt, timeZone)} · ${localDayAndTime(createdAt, timeZone).time}`;
}
