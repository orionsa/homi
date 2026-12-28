"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { removeCalendarsAfterResponse } from "@/lib/calendar/remove-after";
import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { disconnectCalendar } from "@/modules/google";

import { tasksAction } from "../../tasks/tasks-server";

const PATH = "/profile/google-calendar";

/**
 * "Disconnect Google Calendar", once the adult said yes (spec 013, AC-6.1;
 * contracts/routes.md): behind the `tasks` and `calendar` switches. The
 * calendar is removed after the answer, so Google can't hold it up (AC-6.3).
 */
export async function disconnectCalendarAction(): Promise<void> {
  const user = await tasksAction(PATH);
  if (!(await isReleased("calendar"))) notFound();
  await withUserTransaction(user, disconnectCalendar);
  removeCalendarsAfterResponse();
  revalidatePath(PATH);
}
