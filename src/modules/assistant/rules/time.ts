import type { Time } from "@/lib/zoned-time";

import type { ReadTime } from "../reading/schema";

type PartOfDay = Extract<ReadTime, { kind: "at" }>["part"];

/**
 * The time of day on the house's clocks (spec 016, AC-2.3): an hour from 1 to 7
 * with nothing else said is in the afternoon or evening. Written with a zero
 * ("07:00"), it's the morning: people write it so only on a 24-hour clock.
 * Null for an hour that doesn't exist.
 */
export function clockTime(
  hour: number,
  minute: number,
  part: PartOfDay,
  /** The message, to see how the hour was written. */
  message = "",
): Time | null {
  if (hour === 24 && minute === 0) return "00:00";
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hourOfDay(hour, part, message)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function hourOfDay(hour: number, part: PartOfDay, message: string): number {
  if (hour > 12) return hour;
  switch (part) {
    case "morning":
      return hour === 12 ? 0 : hour;
    case "afternoon":
    case "evening":
      return hour === 12 ? 12 : hour === 0 ? 0 : hour + 12;
    case "night":
      if (hour === 12) return 0;
      return hour >= 6 ? hour + 12 : hour;
    case "not-said": {
      const withZero = new RegExp(`(?<!\\d)0${hour}[:.]?\\d{2}(?!\\d)`).test(message);
      return hour >= 1 && hour <= 7 && !withZero ? hour + 12 : hour;
    }
  }
}

/** A time typed as the answer to "what time?": "16:30", "4", "at 4:30", "ב-5". */
export function typedTime(text: string): Time | null {
  const match = /^(?:at|בשעה|ב)?[\s-]*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(text.trim());
  if (!match) return null;
  const suffix = match[3]?.toLowerCase();
  const part = suffix === "am" ? "morning" : suffix === "pm" ? "afternoon" : "not-said";
  return clockTime(Number(match[1]), Number(match[2] ?? "0"), part, text);
}
