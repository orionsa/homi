import "server-only";

import { sendNotification, WebPushError } from "web-push";

import { PUSH_KEY_SETTINGS } from "@/lib/env";

import { outcomeOf, type Push } from "./outcome";

/** A push waits at the push service up to a day while the phone is offline. */
const TTL_SECONDS = 24 * 60 * 60;
/** Give up waiting for the push service after 10 seconds; it's retried later. */
const TIMEOUT_MS = 10_000;

/**
 * Sends through the real push services with `web-push` (spec 008, research
 * R3): it encrypts the payload for the device (RFC 8291) and signs the
 * request with the push keys (RFC 8292). Null when the keys aren't set
 * (allowed locally only, src/lib/env.ts): then nothing is pushed.
 *
 * With HOMI_FAKE_PUSH (local runs only, for the browser tests) every push is
 * accepted without leaving the machine.
 */
export function webPush(settings: Record<string, string | undefined>): Push | null {
  const [publicKey, privateKey, subject] = PUSH_KEY_SETTINGS.map((name) => settings[name]);
  if (!publicKey || !privateKey || !subject) return null;
  if (settings.HOMI_FAKE_PUSH === "1" && settings.HOMI_ENV === "local") {
    return async () => outcomeOf(201);
  }
  return async (device, payload) => {
    try {
      const result = await sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify(payload),
        {
          vapidDetails: { subject, publicKey, privateKey },
          TTL: TTL_SECONDS,
          urgency: "high",
          timeout: TIMEOUT_MS,
        },
      );
      return outcomeOf(result.statusCode);
    } catch (error) {
      return outcomeOf(error instanceof WebPushError ? error.statusCode : null);
    }
  };
}
