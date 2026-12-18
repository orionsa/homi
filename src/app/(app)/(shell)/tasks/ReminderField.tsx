"use client";

import { useTranslations } from "next-intl";

import { Select } from "@/ui";

/** A reminder choice, as the tasks module names it (spec 008, AC-4.1). */
export type ReminderChoice =
  "none" | "at_time" | "hour_before" | "day_before" | "two_days_before" | "week_before";

const CHOICES: readonly ReminderChoice[] = [
  "none",
  "at_time",
  "hour_before",
  "day_before",
  "two_days_before",
  "week_before",
];

/**
 * "Reminder" on the task and event forms (spec 008, AC-4.1, AC-4.3): none,
 * at the time, 1 hour before (only with a time), 1 day (the day) before, 2
 * days before, 1 week before. Controlled, so a task that loses its time
 * moves off "1 hour before" to "at the time".
 */
export function ReminderField({
  of,
  timed,
  value,
  onChange,
  name = "reminder",
}: {
  of: "task" | "event";
  /** It has a time: "1 hour before" is offered. */
  timed: boolean;
  value: ReminderChoice;
  onChange: (value: ReminderChoice) => void;
  name?: string;
}) {
  const t = useTranslations("tasks.reminder");
  const shown = !timed && value === "hour_before" ? "at_time" : value;
  return (
    <Select
      label={t("label")}
      name={name}
      hint={of === "task" ? t("hint") : t("eventHint")}
      value={shown}
      onChange={(event) => onChange(event.target.value as ReminderChoice)}
      options={CHOICES.filter((choice) => timed || choice !== "hour_before").map((choice) => ({
        value: choice,
        label: of === "event" && choice === "day_before" ? t("eventDay_before") : t(choice),
      }))}
    />
  );
}
