/**
 * Why the notifications module refused something (spec 008,
 * contracts/notifications-module.md). Pages and actions translate the code
 * (messages/*.json "notificationsErrors"); the person never sees database
 * text. The codes are written with dashes, like finance's and tasks'.
 */
export const NOTIFICATION_ERROR_CODES = [
  /** No active member with a login, or the database refused the change: someone else's row. */
  "not-allowed",
  /** The input doesn't meet the rules: a device address, a quiet period, an 11th period. */
  "invalid",
  /** The notification, device or quiet period isn't the caller's, or doesn't exist. */
  "not-found",
  /** It changed since the person saw it: already read, already removed. */
  "changed",
] as const;

export type NotificationErrorCode = (typeof NOTIFICATION_ERROR_CODES)[number];

export class NotificationError extends Error {
  constructor(readonly code: NotificationErrorCode) {
    super(`Notifications: ${code}`);
    this.name = "NotificationError";
  }
}

export function isNotificationError(error: unknown): error is NotificationError {
  return error instanceof NotificationError;
}

/**
 * The checks on what a person or a browser sent (migration 0021): a device's
 * address and keys, a quiet period's days and times. Only these are
 * "invalid"; every other check (a link, a type, who caused it) guards the
 * module's own logic, and a refusal there is a bug that must fail loudly.
 */
const INPUT_CHECKS = [
  "push_subscriptions_endpoint_check",
  "push_subscriptions_p256dh_check",
  "push_subscriptions_auth_check",
  "push_subscriptions_label_check",
  "quiet_hours_start_day_check",
  "quiet_hours_end_day_check",
  "days_together",
  "has_a_length",
];

/** The quiet-hours trigger's refusal (migration 0021): at most 10 periods. */
const TOO_MANY_PERIODS = "A person has at most 10 quiet periods";

/**
 * The notifications error a database error stands for, or null for anything
 * else, which is then thrown as it is: a real fault, not a refusal.
 */
export function fromDatabaseError(error: unknown): NotificationError | null {
  if (typeof error !== "object" || error === null) return null;
  const {
    code,
    constraint_name: constraint,
    message,
  } = error as {
    code?: unknown;
    constraint_name?: unknown;
    message?: unknown;
  };
  // Row-level security refused it: someone else's row, or another house.
  if (code === "42501") return new NotificationError("not-allowed");
  // A reference to a row that isn't in the caller's house, or no longer exists.
  if (code === "23503") return new NotificationError("not-found");
  if (code === "23514") {
    if (typeof constraint === "string" && INPUT_CHECKS.includes(constraint)) {
      return new NotificationError("invalid");
    }
    if (message === TOO_MANY_PERIODS) return new NotificationError("invalid");
  }
  return null;
}

/** Runs a database step, turning the database's refusals into notifications errors. */
export async function refusalsAsNotificationErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
