import type { Day } from "@/lib/months";

import { TaskError } from "../errors";
import { sameLocalDay, zonedMoment, type Time } from "../times";

/**
 * An appointment's start and end in UTC, from its date and times on the
 * house's clocks (spec 007, AC-3.1; research R4). The end is optional; when
 * given it must come after the start, on the same day there (`bad-times`;
 * an appointment across midnight isn't allowed, spec edge cases).
 */
export function appointmentTimes(
  day: Day,
  startTime: Time,
  endTime: Time | null | undefined,
  timeZone: string,
): { starts_at: Date; ends_at: Date | null } {
  const startsAt = zonedMoment(day, startTime, timeZone);
  if (!endTime) return { starts_at: startsAt, ends_at: null };
  const endsAt = zonedMoment(day, endTime, timeZone);
  if (endsAt <= startsAt || !sameLocalDay(startsAt, endsAt, timeZone)) {
    throw new TaskError("bad-times");
  }
  return { starts_at: startsAt, ends_at: endsAt };
}
