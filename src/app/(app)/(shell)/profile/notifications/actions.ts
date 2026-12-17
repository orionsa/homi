"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  addQuietPeriod,
  removeQuietPeriod,
  setTypeEnabled,
  type NotificationErrorCode,
} from "@/modules/notifications";

import {
  notificationsAction,
  notificationsErrorOf,
} from "../../notifications/notifications-server";

export type SettingsResult = { status: "ok" } | { status: "error"; code: NotificationErrorCode };

const PATH = "/profile/notifications";

/** Runs one change to the person's own settings; a refusal comes back to the screen. */
async function change(
  step: Parameters<typeof withUserTransaction<unknown>>[1],
): Promise<SettingsResult> {
  const user = await notificationsAction(PATH);
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { status: "error", ...notificationsErrorOf(error) };
  }
  revalidatePath(PATH);
  return { status: "ok" };
}

/** A type on or off (spec 008, AC-5.1). */
export async function setTypeAction(type: string, enabled: boolean): Promise<SettingsResult> {
  return change((tx) => setTypeEnabled(tx, { type, enabled }));
}

/** Adds a quiet period (AC-5.3): "every day", or from a day and time to a day and time. */
export async function addQuietPeriodAction(input: {
  startDay: number | null;
  startTime: string;
  endDay: number | null;
  endTime: string;
}): Promise<SettingsResult> {
  return change((tx) => addQuietPeriod(tx, input));
}

/** Removes one of the person's quiet periods (AC-5.3). */
export async function removeQuietPeriodAction(id: string): Promise<SettingsResult> {
  return change((tx) => removeQuietPeriod(tx, id));
}
