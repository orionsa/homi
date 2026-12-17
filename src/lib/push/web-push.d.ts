// Types for the parts of `web-push` 4.0.0 that Homi uses (src/lib/push/send.ts,
// scripts/vapid-keys.ts). The package ships none, and @types/web-push
// describes 3.x.
declare module "web-push" {
  export type PushSubscription = {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };

  export type RequestOptions = {
    vapidDetails: { subject: string; publicKey: string; privateKey: string };
    /** Seconds the push service keeps it while the device is offline. */
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    /** Milliseconds before the request is given up. */
    timeout?: number;
  };

  export type SendResult = { statusCode: number; body: string; headers: Record<string, string> };

  export class WebPushError extends Error {
    statusCode: number;
    headers: Record<string, string>;
    body: string;
    endpoint: string;
  }

  export function sendNotification(
    subscription: PushSubscription,
    payload: string,
    options: RequestOptions,
  ): Promise<SendResult>;

  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
