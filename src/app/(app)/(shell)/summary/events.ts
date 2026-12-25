import { todayIn } from "@/lib/months";
import type { EventSummary } from "@/modules/tasks";

/**
 * The event on Events' summary card (spec 012, AC-3.2, AC-3.6; contracts/
 * summary-cards.md "Events, Upcoming"): the first in the list, soonest first,
 * that hasn't started. A timed one has started at its start time, an all-day
 * one or a range of days at the start of its first day. None: no card.
 */
export function nextEvent<Event extends Pick<EventSummary, "startsAt" | "startOn">>(
  events: readonly Event[],
  now: Date,
  timeZone: string,
): Event | null {
  const today = todayIn(timeZone, now);
  return (
    events.find((event) =>
      event.startsAt ? event.startsAt > now : event.startOn !== null && event.startOn > today,
    ) ?? null
  );
}
