import "server-only";

import { getTranslations } from "next-intl/server";

import { formatDay } from "@/lib/format";
import type { HouseMember } from "@/modules/identity";
import { localDayAndTime, type EventParticipant, type EventSummary } from "@/modules/tasks";
import { memberLabels } from "@/ui";

/**
 * When an event is, as every screen shows it (spec 007, AC-6.1): a time
 * slot's date and 24-hour times on the house's clocks, "15/01/2030 ·
 * 18:00–19:30"; an all-day date; or the first and last day, "03/04/2030 –
 * 07/04/2030".
 */
export function eventWhen(
  event: Pick<EventSummary, "kind" | "startsAt" | "endsAt" | "startOn" | "endOn">,
  timeZone: string,
): string {
  if (event.kind === "slot" && event.startsAt) {
    const start = localDayAndTime(event.startsAt, timeZone);
    const end = event.endsAt ? localDayAndTime(event.endsAt, timeZone).time : null;
    return `${formatDay(start.day)} · ${end ? `${start.time}–${end}` : start.time}`;
  }
  if (event.kind === "days" && event.startOn && event.endOn) {
    return `${formatDay(event.startOn)} – ${formatDay(event.endOn)}`;
  }
  return event.startOn ? formatDay(event.startOn) : "";
}

/**
 * Names for who takes part (AC-6.2): members by their label (first name, or
 * full name when it repeats; former members marked), guests marked as
 * guests.
 */
export async function participantNamer(members: readonly HouseMember[]) {
  const t = await getTranslations("events");
  const tasks = await getTranslations("tasks");
  const labels = memberLabels(members);
  return (participant: EventParticipant): string => {
    if (participant.kind === "guest") return t("guest", { name: participant.name });
    const { person } = participant;
    return person.former
      ? tasks("page.formerMember", { name: person.name })
      : (labels.get(person.id) ?? person.name);
  };
}
