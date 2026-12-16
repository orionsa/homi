import { formatDay } from "@/lib/format";
import type { RepeatRule } from "@/modules/tasks";

/** A translator for the `tasks.repeat` messages (next-intl's `t`, server or client). */
export type RepeatTranslator = (key: string, values?: Record<string, string | number>) => string;

/** A Sunday, so day n of the week is this date plus n days (0 = Sunday, as the rule counts). */
const A_SUNDAY = Date.UTC(2023, 0, 1);

/** A weekday's name in the person's language: 0 → "Sunday", "יום ראשון". */
export function weekdayName(day: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(A_SUNDAY + day * 86_400_000),
  );
}

/** "Dana and Avi", "דנה ואבי": names joined the language's way. */
function joined(names: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(names);
}

/** "15 March", "15 במרץ": a yearly task's day, from its first date. */
function dayOfYear(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

/**
 * A repeating task's rule in words (spec 007, AC-9.1; contracts/routes.md
 * `/tasks/[id]`): "Every Sunday and Wednesday, rotating between Dana and
 * Avi". `rotation` is the names in turn order; empty when one person (or
 * nobody) does every occurrence.
 */
export function repeatWords(
  rule: RepeatRule,
  rotation: readonly string[],
  t: RepeatTranslator,
  locale: string,
): string {
  const interval = rule.interval ?? 1;
  let words: string;
  switch (rule.frequency) {
    case "daily":
      words = t("daily", { interval });
      break;
    case "weekly":
      words = t("weekly", {
        interval,
        days: joined(
          [...(rule.weekdays ?? [])].sort().map((day) => weekdayName(day, locale)),
          locale,
        ),
      });
      break;
    case "monthly":
      words =
        rule.monthDay !== undefined
          ? t("monthlyDay", { interval, day: rule.monthDay })
          : t("monthlyWeekday", {
              interval,
              week: rule.monthWeek ?? 1,
              weekday: weekdayName(rule.monthWeekday ?? 0, locale),
            });
      break;
    case "yearly":
      words = t("yearly", { interval, date: dayOfYear(rule.startsOn, locale) });
      break;
  }
  if (rule.endsOn !== undefined) words = t("until", { rule: words, date: formatDay(rule.endsOn) });
  else if (rule.endCount !== undefined) words = t("times", { rule: words, count: rule.endCount });
  if (rotation.length > 1) words = t("rotating", { rule: words, names: joined(rotation, locale) });
  return words;
}
