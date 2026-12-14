import { formatDay } from "@/lib/format";
import { todayIn } from "@/lib/months";

/**
 * A list's name as the screens show it (spec 005): a list's own name (the
 * Supermarket list's too, once renamed: AC-3.5), the Supermarket list's
 * translated name, or, for an unnamed quick list, "Quick list" and the day
 * it was made in the house's time zone (AC-4.1). Typed by someone exactly
 * when `name` isn't null (`isTyped`).
 */
export function listName(
  list: { isMain: boolean; name: string | null; createdAt: Date },
  words: { supermarket: string; quickList: (date: string) => string },
  timeZone: string,
): string {
  if (list.name) return list.name;
  if (list.isMain) return words.supermarket;
  return words.quickList(formatDay(todayIn(timeZone, list.createdAt)));
}

/** Whether the name shown was typed by someone (shown in its own direction). */
export function isTyped(list: { name: string | null }): boolean {
  return list.name !== null;
}
