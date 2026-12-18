import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import { isReleased } from "@/lib/release";
import { listMembers } from "@/modules/identity";
import { getHouseDefaults } from "@/modules/tasks";

import { tasksPage } from "../../tasks/tasks-server";
import { EventForm } from "../EventForm";
import { EventsScreen } from "../EventsScreen";
import { pickerMembers } from "../form-data";

/**
 * Adding an event (spec 007, AC-6.1, AC-6.2; contracts/routes.md
 * `/events/new`): from "+ Event" and from Events. Once saved, the new
 * event's page opens, where its tasks are added (AC-6.3).
 */
export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string | string[] }>;
}) {
  const { user } = await tasksPage();
  const { back: backParam } = await searchParams;
  const back = safeNext(typeof backParam === "string" ? backParam : undefined, "/events");
  const t = await getTranslations("events.form");
  const { members, defaults } = await withUserTransaction(user, async (tx) => ({
    members: await listMembers(tx),
    // Spec 008 (AC-4.5): a new event's reminder starts from the house's default.
    defaults: await getHouseDefaults(tx),
  }));
  return (
    <EventsScreen title={t("newTitle")} back={back} form>
      <EventForm
        members={pickerMembers(members)}
        back={back}
        reminders={await isReleased("notifications")}
        values={{
          kind: "slot",
          title: "",
          date: "",
          startTime: "",
          endTime: "",
          allDayDate: "",
          startOn: "",
          endOn: "",
          location: "",
          note: "",
          participants: [],
          guests: [],
          reminder: defaults.eventReminder,
        }}
      />
    </EventsScreen>
  );
}
