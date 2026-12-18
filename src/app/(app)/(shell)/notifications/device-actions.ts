"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  clearDeviceCookie,
  readDeviceCookie,
  setDeviceCookie,
} from "@/lib/notifications/device-cookie";
import { sendAfterResponse } from "@/lib/notifications/send-after";
import { finishSetupStep, getCurrentMember } from "@/modules/identity";
import {
  registerDevice,
  removeDevice,
  sendTest,
  type NotificationErrorCode,
} from "@/modules/notifications";

import { notificationsAction, notificationsErrorOf } from "./notifications-server";

export type DeviceActionResult = { error: { code: NotificationErrorCode } } | null;

/**
 * Turns notifications on for this browser (spec 008, AC-1.3): saves the
 * device, remembers it in the `homi_device` cookie, finishes the "Install and
 * notifications" step (research R12) and sends the test notification right
 * after the response. From the install step and from personal settings.
 */
export async function turnOnThisDeviceAction(
  subscription: unknown,
  from: "setup" | "profile",
): Promise<DeviceActionResult> {
  const user = await notificationsAction(
    from === "setup" ? "/setup/notifications" : "/profile/notifications",
  );
  const userAgent = (await headers()).get("user-agent") ?? "";
  const input =
    typeof subscription === "object" && subscription !== null
      ? { ...subscription, userAgent }
      : subscription;
  let saved: { deviceId: string; memberId: string };
  try {
    saved = await withUserTransaction(user, async (tx) => {
      const deviceId = await registerDevice(tx, input);
      await finishSetupStep(tx, "notifications");
      const current = await getCurrentMember(tx);
      if (!current) throw new Error("No membership after saving a device.");
      return { deviceId, memberId: current.member.id };
    });
  } catch (error) {
    return { error: notificationsErrorOf(error) };
  }
  await setDeviceCookie(saved.deviceId);
  sendAfterResponse([saved.memberId]);
  revalidatePath("/", "layout");
  return null;
}

/** Turns notifications off for this browser (AC-1.6); the page drops the browser's subscription. */
export async function turnOffThisDeviceAction(): Promise<DeviceActionResult> {
  const user = await notificationsAction("/profile/notifications");
  const deviceId = await readDeviceCookie();
  if (deviceId) {
    try {
      await withUserTransaction(user, (tx) => removeDevice(tx, deviceId));
    } catch (error) {
      const { code } = notificationsErrorOf(error);
      // Already off: what the person wanted.
      if (code !== "not-found") return { error: { code } };
    }
  }
  await clearDeviceCookie();
  revalidatePath("/profile/notifications");
  return null;
}

/** "Send a test" to this browser (AC-1.6). */
export async function sendTestAction(): Promise<DeviceActionResult> {
  const user = await notificationsAction("/profile/notifications");
  const deviceId = await readDeviceCookie();
  if (!deviceId) return { error: { code: "not-found" } };
  let memberId: string;
  try {
    memberId = await withUserTransaction(user, async (tx) => {
      await sendTest(tx, deviceId);
      const current = await getCurrentMember(tx);
      if (!current) throw new Error("No membership after sending a test.");
      return current.member.id;
    });
  } catch (error) {
    return { error: notificationsErrorOf(error) };
  }
  sendAfterResponse([memberId]);
  return null;
}
