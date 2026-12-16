import type { RepeatRule } from "@/modules/tasks";

/**
 * What the form's "Repeat" section sends (RepeatFields), as JSON in one
 * hidden field. The first date isn't in it: it is the task's own date (a
 * to-do's due date or an appointment's date), so the action adds it, and
 * "the same date" or "the same weekday" in a month is read from it.
 */
export type RepeatChoice = {
  frequency: RepeatRule["frequency"];
  interval: number;
  /** Weekly: 0 (Sunday) – 6. */
  weekdays?: number[];
  /** Monthly: the first date's day of the month, or its weekday ("the second Tuesday"). */
  monthBy?: "date" | "weekday";
  ends: "never" | "on" | "after";
  endsOn?: string;
  endCount?: number;
};

/** The day of the week (0 = Sunday) and of the month of a day "YYYY-MM-DD". */
function partsOf(day: string): { weekday: number; monthDay: number } {
  const date = new Date(`${day}T00:00:00Z`);
  return { weekday: date.getUTCDay(), monthDay: date.getUTCDate() };
}

/**
 * The rule the module checks (spec 007, AC-9.1), from the form's choice and
 * the first date. Anything odd is passed on as it is, for the module's Zod
 * schema to refuse: this only reshapes, it never decides what's valid.
 */
export function ruleFromChoice(choice: RepeatChoice, startsOn: string): RepeatRule {
  const { weekday, monthDay } = partsOf(startsOn);
  const monthly = choice.frequency === "monthly";
  return {
    frequency: choice.frequency,
    interval: choice.interval,
    startsOn,
    ...(choice.frequency === "weekly" ? { weekdays: choice.weekdays ?? [] } : {}),
    ...(monthly && choice.monthBy !== "weekday" ? { monthDay } : {}),
    ...(monthly && choice.monthBy === "weekday"
      ? { monthWeek: Math.ceil(monthDay / 7), monthWeekday: weekday }
      : {}),
    ...(choice.ends === "on" ? { endsOn: choice.endsOn ?? "" } : {}),
    ...(choice.ends === "after" ? { endCount: choice.endCount ?? 0 } : {}),
  };
}

/**
 * The form's choice for a rule already saved, when editing the occurrence
 * numbered `number`: "after N times" becomes how many are left from it, this
 * one included, since a change from now on counts from there.
 */
export function choiceFromRule(rule: RepeatRule, number = 0): RepeatChoice {
  return {
    frequency: rule.frequency,
    interval: rule.interval ?? 1,
    ...(rule.weekdays ? { weekdays: [...rule.weekdays].sort() } : {}),
    ...(rule.frequency === "monthly"
      ? { monthBy: rule.monthWeek !== undefined ? ("weekday" as const) : ("date" as const) }
      : {}),
    ends: rule.endsOn !== undefined ? "on" : rule.endCount !== undefined ? "after" : "never",
    ...(rule.endsOn !== undefined ? { endsOn: rule.endsOn } : {}),
    ...(rule.endCount !== undefined ? { endCount: Math.max(1, rule.endCount - number) } : {}),
  };
}

/** Reads the hidden field; `undefined` when the task doesn't repeat or the text isn't JSON. */
export function parseRepeatChoice(text: string | undefined): RepeatChoice | undefined {
  if (!text) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? (value as RepeatChoice) : undefined;
  } catch {
    return undefined;
  }
}
