/**
 * What a push service's answer means for one device (spec 008, research R4;
 * FR-016, AC-1.7). Pure, so the sender's rules are tested without a network.
 */

/** A device as the push service knows it: where to send, and its encryption keys. */
export type PushDevice = { endpoint: string; p256dh: string; auth: string };

/**
 * Everything a push carries (AC-7.2): the finished text, where it opens, its
 * buttons and the notification's id. Encrypted for the device by `web-push`.
 */
export type PushPayload = {
  id: string;
  title: string;
  body: string;
  link: string;
  /** The buttons, each with its title in the person's language. */
  actions: { action: string; title: string }[];
};

export type PushOutcome =
  /** Accepted by the push service. */
  | { kind: "sent" }
  /** The device is gone (404, 410): drop it, never try again. */
  | { kind: "gone"; error: string }
  /** Busy or failing (429, 5xx) or no answer: try again later. */
  | { kind: "retry"; error: string }
  /** Refused for good (another 4xx): give up on this device for this notification. */
  | { kind: "failed"; error: string };

/** Sends one payload to one device. `web-push` in the app; a fake in tests. */
export type Push = (device: PushDevice, payload: PushPayload) => Promise<PushOutcome>;

/**
 * The outcome for a push service's status code; null when no answer came
 * (a timeout or a network error). The error holds the code and a short
 * reason, never the payload or the address.
 */
export function outcomeOf(status: number | null): PushOutcome {
  if (status !== null && status >= 200 && status <= 299) return { kind: "sent" };
  if (status === 404 || status === 410) return { kind: "gone", error: `${status} gone` };
  if (status === null) return { kind: "retry", error: "no answer" };
  if (status === 429 || status >= 500) return { kind: "retry", error: `${status} try later` };
  return { kind: "failed", error: `${status} refused` };
}
