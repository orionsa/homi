import "server-only";

import { cookies } from "next/headers";

/**
 * The `homi_device` cookie (spec 008, research R10): which saved device this
 * browser is, so personal settings can say "This device: on" and signing out
 * can turn it off (AC-1.6, AC-6.3). Only the device's id, http-only, sent
 * only to Homi. It names nothing on its own: the device is looked up as the
 * signed-in person's, so a cookie copied elsewhere does nothing.
 */
export const DEVICE_COOKIE = "homi_device";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This browser's saved device, or null. */
export async function readDeviceCookie(): Promise<string | null> {
  const value = (await cookies()).get(DEVICE_COOKIE)?.value ?? null;
  return value !== null && UUID.test(value) ? value : null;
}

/** Remembers this browser's device after it's saved (a server action or route). */
export async function setDeviceCookie(deviceId: string): Promise<void> {
  (await cookies()).set(DEVICE_COOKIE, deviceId, {
    httpOnly: true,
    sameSite: "lax",
    // https everywhere but a local run on http://localhost.
    secure: !(process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("http://"),
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
}

/** Forgets this browser's device (turned off, or signed out). */
export async function clearDeviceCookie(): Promise<void> {
  (await cookies()).delete(DEVICE_COOKIE);
}
