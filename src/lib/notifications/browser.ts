/**
 * What this browser can do about notifications (spec 008, research R12;
 * AC-1.2–AC-1.4), and turning them on or off here. Browser-only: used by the
 * install step and personal settings.
 */

export type PushSupport =
  /** An iPhone or iPad in the browser: notifications only from the home-screen app (AC-1.2). */
  | "ios-browser"
  /** This browser can't receive notifications at all. */
  | "unsupported"
  /** It can: Allow may be offered. */
  | "supported";

export type Permission = "default" | "granted" | "denied";

/** An iPhone or iPad, including iPads that call themselves a Mac. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** An Android phone or tablet. */
export function isAndroid(userAgent: string): boolean {
  return /Android/.test(userAgent);
}

/** Whether Homi runs as the installed app (from the home screen). */
export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** What this browser can do (AC-1.2). */
export function pushSupport(): PushSupport {
  if (isIos(navigator.userAgent, navigator.maxTouchPoints) && !isStandalone()) {
    return "ios-browser";
  }
  const capable =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return capable ? "supported" : "unsupported";
}

/** Whether the person allowed, refused, or hasn't been asked yet (AC-1.4). */
export function permission(): Permission {
  return "Notification" in window ? Notification.permission : "default";
}

/** Homi's service worker, registered if it isn't yet. */
async function workerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** The push key as the browser wants it. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export type Subscribed =
  | { kind: "subscribed"; subscription: PushSubscriptionJSON }
  /** The person or the browser refused (AC-1.4). */
  | { kind: "denied" }
  /** It didn't work here: no key, or the browser failed. */
  | { kind: "failed" };

/**
 * Asks the browser for permission (if it hasn't been given) and subscribes
 * this browser with Homi's public push key (AC-1.3). Uses the browser's
 * existing subscription when there is one.
 */
export async function subscribe(publicKey: string | undefined): Promise<Subscribed> {
  if (!publicKey) {
    console.warn("Homi: notifications couldn't be turned on here.", "No push key in this build.");
    return { kind: "failed" };
  }
  try {
    const answer =
      Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
    if (answer !== "granted") return { kind: "denied" };
    const registration = await workerRegistration();
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      }));
    return { kind: "subscribed", subscription: subscription.toJSON() };
  } catch (error) {
    // The browser's own reason, for whoever looks at the console: the person
    // only sees "couldn't be turned on here". It holds no personal data.
    console.warn("Homi: notifications couldn't be turned on here.", describe(error));
    return permission() === "denied" ? { kind: "denied" } : { kind: "failed" };
  }
}

/** An error's kind and message, without anything else it carries. */
export function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/**
 * Drops this browser's subscription (turned off here, or signing out;
 * AC-6.3). Never throws, and gives up after 3 seconds so signing out never
 * waits long.
 */
export async function unsubscribe(): Promise<void> {
  await Promise.race([dropSubscription(), new Promise((done) => setTimeout(done, 3000))]);
}

async function dropSubscription(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  } catch {
    // Nothing to drop, or the browser refused: the server side is off anyway.
  }
}

/** Registers Homi's service worker, so notifications show while Homi is closed. Never throws. */
export async function registerWorker(): Promise<void> {
  try {
    if ("serviceWorker" in navigator)
      await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    // Without it notifications don't show here; the list still has them.
  }
}
