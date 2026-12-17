"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import { setHouseDefaults } from "@/modules/tasks";

import { notificationsAction } from "../../../notifications/notifications-server";
import { taskErrorOf, type TaskFormError } from "../../../tasks/tasks-server";

export type DefaultsState = { status: "saved" } | { status: "error"; error: TaskFormError } | null;

/**
 * Saves the house's reminder defaults (spec 008, AC-4.5): new tasks and
 * events start from them; existing ones keep their own.
 */
export async function saveHouseDefaultsAction(
  _previous: DefaultsState,
  formData: FormData,
): Promise<DefaultsState> {
  const user = await notificationsAction("/settings/house/notifications");
  try {
    await withUserTransaction(user, (tx) =>
      setHouseDefaults(tx, {
        taskReminder: formData.get("taskReminder"),
        eventReminder: formData.get("eventReminder"),
      }),
    );
  } catch (error) {
    return { status: "error", error: taskErrorOf(error) };
  }
  revalidatePath("/settings/house/notifications");
  return { status: "saved" };
}
