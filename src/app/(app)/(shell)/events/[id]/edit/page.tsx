import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { listMembers } from "@/modules/identity";
import { getEvent, isTaskError, localDayAndTime } from "@/modules/tasks";

import { tasksPage } from "../../../tasks/tasks-server";
import { EventForm } from "../../EventForm";
import { EventsScreen } from "../../EventsScreen";
import { pickerMembers } from "../../form-data";

/**
 * Editing an event (spec 007, AC-6.6; contracts/routes.md
 * `/events/[id]/edit`): the form with its values, times on the house's
 * clocks. Any adult may edit it. Another house's event, a deleted one or an
 * unknown id: "page not found".
 */
export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await tasksPage();
  const { id } = await params;
  const t = await getTranslations("events.form");
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      return { event: await getEvent(tx, id), members: await listMembers(tx) };
    } catch (error) {
      if (isTaskError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { event, members } = loaded;
  const start = event.startsAt ? localDayAndTime(event.startsAt, house.timeZone) : null;
  const end = event.endsAt ? localDayAndTime(event.endsAt, house.timeZone) : null;
  const back = `/events/${event.id}`;

  return (
    <EventsScreen title={t("editTitle")} back={back} form>
      <EventForm
        eventId={event.id}
        members={pickerMembers(members)}
        back={back}
        reminders={await isReleased("notifications")}
        values={{
          kind: event.kind,
          title: event.title,
          date: start?.day ?? "",
          startTime: start?.time ?? "",
          endTime: end?.time ?? "",
          allDayDate: event.kind === "all_day" ? (event.startOn ?? "") : "",
          startOn: event.kind === "days" ? (event.startOn ?? "") : "",
          endOn: event.endOn ?? "",
          location: event.location ?? "",
          note: event.note ?? "",
          participants: event.participants.flatMap((each) =>
            each.kind === "member" ? [each.person.id] : [],
          ),
          guests: event.participants.flatMap((each) => (each.kind === "guest" ? [each.name] : [])),
          reminder: event.reminder,
        }}
      />
    </EventsScreen>
  );
}
