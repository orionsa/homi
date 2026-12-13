import { formatDay } from "@/lib/format";
import { todayIn } from "@/lib/months";

/**
 * A list's name as the screens show it (spec 005): the Supermarket list's
 * translated name, a list's own name, or, for an unnamed quick list, "Quick
 * list" and the day it was made in the house's time zone (AC-4.1).
 */
export function listName(
  list: { isMain: boolean; name: string | null; createdAt: Date },
  words: { supermarket: string; quickList: (date: string) => string },
  timeZone: string,
): string {
  if (list.isMain) return words.supermarket;
  if (list.name) return list.name;
  return words.quickList(formatDay(todayIn(timeZone, list.createdAt)));
}
