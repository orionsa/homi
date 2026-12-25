import { getLocale, getTranslations } from "next-intl/server";

import { formatDay, formatMonth, formatWeekday } from "@/lib/format";
import { monthOf } from "@/lib/months";
import { localDayAndTime, type EventParticipant, type EventSummary } from "@/modules/tasks";
import { SummaryCard } from "@/ui";

import { eventWhen } from "../events/event-shown";
import { nextEvent } from "./events";
import { eventPeople } from "./people";

/**
 * Events' summary card (spec 012, AC-3.1): the next event that hasn't
 * started. The big number is its day of the month; the time, or the days of a
 * range, its place and who takes part are under its title. It opens the event.
 */
export async function EventsSummary({
  events,
  timeZone,
  nameOf,
}: {
  /** "Upcoming", in the list's order. */
  events: readonly EventSummary[];
  timeZone: string;
  /** How the rows name a participant. */
  nameOf: (participant: EventParticipant) => string;
}) {
  const event = nextEvent(events, new Date(), timeZone);
  if (!event) return null;
  const t = await getTranslations("summary.events");
  const locale = await getLocale();
  const day = event.startsAt ? localDayAndTime(event.startsAt, timeZone).day : event.startOn!;
  const { people, guests, names } = eventPeople(event.participants, nameOf);
  return (
    <SummaryCard
      href={`/events/${event.id}`}
      label={formatWeekday(day, locale)}
      value={String(Number(day.slice(8, 10)))}
      unit={formatMonth(monthOf(day), locale)}
      title={event.title}
      people={people}
      details={[hours(event, timeZone), event.location, ...guests].filter((each) => each !== null)}
      sentence={[
        `${t("next", { title: event.title, weekday: formatWeekday(day, locale) })} ${eventWhen(event, timeZone)}`,
        event.location,
        ...names,
      ]
        .filter(Boolean)
        .join(", ")}
    />
  );
}

/** Its times ("18:00–19:30") or, for a range, its days; an all-day event has neither. */
function hours(event: EventSummary, timeZone: string): string | null {
  if (event.startsAt) {
    const { time } = localDayAndTime(event.startsAt, timeZone);
    return event.endsAt ? `${time}–${localDayAndTime(event.endsAt, timeZone).time}` : time;
  }
  if (event.kind === "days" && event.startOn && event.endOn) {
    return `${formatDay(event.startOn)} – ${formatDay(event.endOn)}`;
  }
  return null;
}
