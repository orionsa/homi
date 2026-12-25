import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { getDesign } from "@/lib/look";
import { listMembers } from "@/modules/identity";
import { listEvents } from "@/modules/tasks";
import { Button, CalendarDays, EmptyState, EventRow, ListSection, RowList, Trash2 } from "@/ui";

import { tasksPage } from "../tasks/tasks-server";
import { EventsSummary } from "../summary/EventsSummary";
import { eventWhen, participantNamer } from "./event-shown";
import { EventsScreen } from "./EventsScreen";

/**
 * Events (spec 007, AC-6.5; contracts/routes.md `/events`): upcoming events
 * (ending today or later in the house's time zone) soonest first, or "Past"
 * (`?past=1`) newest first. Each row shows when it is, its place and who
 * takes part; it has no owner and no status (AC-6.7). "Deleted events" is
 * at the end (AC-6.6). Adding one is the frame's "+". In the new look,
 * "Upcoming" opens with the next event (spec 012, AC-3.1).
 */
export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ past?: string | string[] }>;
}) {
  const { user, house } = await tasksPage();
  const params = await searchParams;
  const past = params.past === "1";
  const t = await getTranslations("events");
  const { events, members } = await withUserTransaction(user, async (tx) => ({
    events: await listEvents(tx, { past }),
    members: await listMembers(tx),
  }));
  const nameOf = await participantNamer(members);
  const inNewLook = (await getDesign()).kind === "look";
  const section = past ? "past" : "upcoming";

  return (
    <EventsScreen title={t("title")} section={section}>
      {inNewLook && !past ? (
        <EventsSummary events={events} timeZone={house.timeZone} nameOf={nameOf} />
      ) : null}
      {events.length === 0 ? (
        <EmptyState icon={CalendarDays} title={t(`empty.${section}`)} />
      ) : (
        <ListSection>
          <RowList lines={false} label={t(`sections.${section}`)}>
            {events.map((event) => (
              <li key={event.id}>
                <EventRow
                  title={event.title}
                  when={eventWhen(event, house.timeZone)}
                  location={event.location ?? undefined}
                  participants={
                    event.participants.length > 0
                      ? event.participants.map(nameOf).join(", ")
                      : undefined
                  }
                  href={`/events/${event.id}`}
                />
              </li>
            ))}
          </RowList>
        </ListSection>
      )}
      <div>
        <Button href="/events/deleted" variant="ghost" size="sm" icon={Trash2}>
          {t("deletedLink")}
        </Button>
      </div>
    </EventsScreen>
  );
}
