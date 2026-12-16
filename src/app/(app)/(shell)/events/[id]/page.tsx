import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { withUserTransaction } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { listMembers } from "@/modules/identity";
import { getEvent, isTaskError, listTasks } from "@/modules/tasks";
import { Button, Card, Plus, TaskRow, Text, UserText } from "@/ui";

import { Photos } from "../../tasks/Photos";
import { taskRowMaker } from "../../tasks/task-rows";
import { tasksPage } from "../../tasks/tasks-server";
import { eventWhen, participantNamer } from "../event-shown";
import { EventButtons } from "../EventButtons";
import { EventsScreen } from "../EventsScreen";
import { LinkTaskButton } from "../LinkTaskSheet";
import { UnlinkTaskButton } from "../UnlinkTaskButton";

/**
 * One event (spec 007; contracts/routes.md `/events/[id]`): when it is, its
 * place, who takes part (guests marked) and its note (AC-6.1, AC-6.2); its
 * tasks with their status and assignee, "Add a task" and "Link a task", and
 * "Remove from the event" on each (AC-6.3, AC-6.4); its photos (AC-7.3,
 * AC-7.4); Edit and Delete
 * (AC-6.6). It has no owner and no status (AC-6.7). Another house's event,
 * a deleted one or an unknown id: "page not found".
 */
export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await tasksPage();
  const { id } = await params;
  const t = await getTranslations("events");
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      const event = await getEvent(tx, id);
      return {
        event,
        members: await listMembers(tx),
        // Tasks that can be linked: every task not done or cancelled, not already in it.
        others: (await listTasks(tx, "all")).filter((task) => task.event?.id !== event.id),
      };
    } catch (error) {
      if (isTaskError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { event, members, others } = loaded;
  const nameOf = await participantNamer(members);
  const rowOf = await taskRowMaker(members, house.timeZone);

  const fields: { label: string; value: ReactNode }[] = [
    {
      label: t("page.when"),
      value: `${t(`kind.${event.kind}`)} · ${eventWhen(event, house.timeZone)}`,
    },
  ];
  if (event.location) {
    fields.push({ label: t("page.location"), value: <UserText>{event.location}</UserText> });
  }
  if (event.participants.length > 0) {
    fields.push({
      label: t("page.participants"),
      value: <UserText>{event.participants.map(nameOf).join(", ")}</UserText>,
    });
  }
  if (event.note) {
    fields.push({
      label: t("page.note"),
      value: (
        <span className="whitespace-pre-line">
          <UserText>{event.note}</UserText>
        </span>
      ),
    });
  }

  return (
    <EventsScreen title={event.title} userTitle back="/events" form>
      <Card as="section">
        <dl className="flex flex-col gap-3">
          {fields.map((field) => (
            <div key={field.label} className="flex flex-col gap-0.5">
              <dt>
                <Text variant="caption" tone="muted">
                  {field.label}
                </Text>
              </dt>
              <dd>
                <Text>{field.value}</Text>
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <section className="flex flex-col gap-2" aria-labelledby="event-tasks">
        <Text variant="subtitle" as="h2" id="event-tasks">
          {t("page.tasks")}
        </Text>
        {event.tasks.length === 0 ? (
          <Text tone="muted">{t("page.noTasks")}</Text>
        ) : (
          <ul className="flex flex-col" aria-label={t("page.tasks")}>
            {event.tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  {/* Inside its own event, the event's name would only repeat the page's title. */}
                  <TaskRow {...rowOf(task)} eventName={undefined} />
                </div>
                <UnlinkTaskButton eventId={event.id} taskId={task.id} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            href={`/tasks/new?${new URLSearchParams({ event: event.id, back: `/events/${event.id}` })}`}
            variant="secondary"
            icon={Plus}
          >
            {t("page.addTask")}
          </Button>
          <LinkTaskButton
            eventId={event.id}
            tasks={others.map((task) => ({
              id: task.id,
              title: task.title,
              eventName: task.event?.title,
            }))}
          />
        </div>
      </section>

      <Photos
        owner={{ eventId: event.id }}
        photos={event.photos.map((photo) => ({ id: photo.id, url: photoUrl(photo.path) ?? "" }))}
      />

      <EventButtons eventId={event.id} editHref={`/events/${event.id}/edit`} />
    </EventsScreen>
  );
}
