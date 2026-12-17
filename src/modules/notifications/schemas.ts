import { z } from "zod";

import { NOTIFICATION_ACTIONS, NOTIFICATION_TYPES, SETTING_TYPES } from "./rules/catalog";

/**
 * The notifications module's input checks (spec 008, data-model.md). Every
 * value from a request or a browser is checked with these before use; the
 * database checks the same rules again (migration 0021).
 */

export const idSchema = z.uuid();

/**
 * The push services a device address may be on (research R10): Google,
 * Apple, Mozilla and Microsoft. https, the host right after the scheme (no
 * user name, no port), then a path: the same rule as
 * `notifications.is_push_endpoint`. Anything else is refused, so Homi's
 * server never posts to an address someone made up.
 */
const PUSH_ENDPOINT =
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)\/[^\s]+$/;

/** data-model.md `push_subscriptions.endpoint`: up to 2,000 characters, on the list. */
export const endpointSchema = z.string().max(2000).regex(PUSH_ENDPOINT);

/** A browser's key, base64url as the browser gives it (`notifications.is_key`). */
const keySchema = (maxLength: number) =>
  z
    .string()
    .min(1)
    .max(maxLength)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/);

/** data-model.md `push_subscriptions.p256dh`: the device's public key. */
export const p256dhSchema = keySchema(200);

/** data-model.md `push_subscriptions.auth`: the device's secret. */
export const authKeySchema = keySchema(100);

/** data-model.md `queue.type`: one of the catalog's types, `test` and `summary` included. */
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);

/** data-model.md `preferences.type`: a type with a setting (not `test` or `summary`). */
export const settingTypeSchema = z.enum(SETTING_TYPES);

/**
 * data-model.md `queue.link`: a path inside Homi, up to 500 characters. "/"
 * and then not a second "/" or "\", which browsers would read as another site.
 */
export const linkSchema = z
  .string()
  .max(500)
  // No spaces or control characters: browsers drop them from a link before
  // reading it, so "/\t/elsewhere" would lead to another site.
  .regex(/^\/(?:$|[^/\\\s])[^\s\x00-\x1f\x7f]*$/);

/** data-model.md `queue.actions`: up to 3 of the known buttons. */
export const actionsSchema = z.array(z.enum(NOTIFICATION_ACTIONS)).max(3);

/** A day of the week: 0 (Sunday) to 6. */
export const weekdaySchema = z.number().int().min(0).max(6);

/** A time of day on the house's clocks, "22:00" (24-hour). */
export const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/**
 * data-model.md `quiet_hours`: "every day" from a time to a time (no days),
 * or from a day and time to a day and time. It must have a length: different
 * times every day, or a different day and time from start to end.
 */
export const quietPeriodSchema = z
  .object({
    startDay: weekdaySchema.nullable(),
    startTime: timeOfDaySchema,
    endDay: weekdaySchema.nullable(),
    endTime: timeOfDaySchema,
  })
  .refine((period) => (period.startDay === null) === (period.endDay === null), {
    message: "Both days, or neither",
  })
  .refine((period) => period.startDay !== period.endDay || period.startTime !== period.endTime, {
    message: "A quiet period starts and ends at different times",
  });

export type QuietPeriod = z.infer<typeof quietPeriodSchema>;
