import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate } from "@/lib/format";
import { listDeletedEvents } from "@/modules/tasks";
import { Card, EmptyState, Text, Trash2 } from "@/ui";

import { tasksPage } from "../../tasks/tasks-server";
import { EventsScreen } from "../EventsScreen";
import { RestoreEventButton } from "./RestoreEventButton";

/**
 * "Deleted events" (spec 007, AC-6.6; contracts/routes.md `/events/deleted`):
 * the house's deleted events, newest first, with who deleted them and when,
 * and "Restore" on each.
 */
export default async function DeletedEventsPage() {
  const { user, house } = await tasksPage();
  const t = await getTranslations("events.deletedPage");
  const events = await withUserTransaction(user, (tx) => listDeletedEvents(tx));

  return (
    <EventsScreen title={t("title")} back="/events">
      {events.length === 0 ? (
        <EmptyState icon={Trash2} title={t("empty")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map((event) => {
            const when = formatDate(event.deletedAt, house.timeZone);
            return (
              <li key={event.id}>
                <Card>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <Text truncate userText>
                        {event.title}
                      </Text>
                      <Text variant="caption" tone="muted">
                        {event.deletedBy
                          ? t("by", { name: event.deletedBy.name, date: when })
                          : t("byUnknown", { date: when })}
                      </Text>
                    </div>
                    <RestoreEventButton eventId={event.id} />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </EventsScreen>
  );
}
