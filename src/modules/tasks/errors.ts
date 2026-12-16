/**
 * Why the tasks module refused something (spec 007,
 * contracts/tasks-module.md). Pages and actions translate the code
 * (messages/*.json "tasksErrors"); the person never sees database text.
 * The codes are written with dashes, like finance's and shopping's.
 */
export const TASK_ERROR_CODES = [
  /** No active member with a login: a newcomer or a removed member. */
  "not-allowed",
  /** The task, event or comment isn't in the caller's house, or doesn't exist. */
  "not-found",
  /**
   * The task changed since the person saw it: someone took, answered,
   * reassigned, finished or cancelled it a moment ago (research R3). The
   * error carries the task's status and assignee now.
   */
  "changed",
  /** Accepting or declining a task that is waiting for someone else (AC-2.7). */
  "not-assignee",
  /** An assignee or rotation member who isn't an active adult of the house. */
  "not-adult",
  /** Editing or deleting someone else's comment (AC-7.2). */
  "not-author",
  /** An 11th photo on a task or an event (AC-7.3). */
  "too-many-photos",
  /** An end before the start, or on another day (AC-3.1, AC-6.1). */
  "bad-times",
  /** Changing the type would drop the time and place: confirm first (AC-3.3). */
  "type-change-needs-confirm",
  /** An occurrence of a repeating task: "just this one" or "from now on"? (AC-9.6, AC-9.7) */
  "series-scope-needed",
  /** The input doesn't meet the rules (a length, a date, a repeat rule …). */
  "invalid",
] as const;

export type TaskErrorCode = (typeof TASK_ERROR_CODES)[number];

/** The task as it is now, for "changed": what the person is told happened. */
export type TaskNow = { status: string; assigneeId: string | null };

export class TaskError extends Error {
  constructor(
    readonly code: TaskErrorCode,
    readonly now?: TaskNow,
  ) {
    super(`Tasks: ${code}`);
    this.name = "TaskError";
  }
}

export function isTaskError(error: unknown): error is TaskError {
  return error instanceof TaskError;
}

/**
 * The checks on what a person typed (migration 0017): a length, an end
 * before a start, a repeat rule's numbers. Only these are "invalid"; every
 * other check (status and assignee agree, fields set together) guards the
 * module's own logic, and a refusal there is a bug that must fail loudly.
 */
const INPUT_CHECKS = [
  "tasks_title_check",
  "tasks_description_check",
  "tasks_location_check",
  "tasks_decline_reason_check",
  "series_title_check",
  "series_description_check",
  "series_location_check",
  "series_interval_check",
  "series_weekdays_check",
  "series_month_day_check",
  "series_month_week_check",
  "series_month_weekday_check",
  "series_end_count_check",
  "events_title_check",
  "events_location_check",
  "events_note_check",
  "event_participants_guest_name_check",
  "comments_body_check",
];

/** The checks that an end comes after its start (AC-3.1, AC-6.1). */
const TIME_CHECKS = ["ends_after_start", "template_times"];

/**
 * The tasks error a database error stands for, or null for anything else,
 * which is then thrown as it is: a real fault, not a refusal.
 */
export function fromDatabaseError(error: unknown): TaskError | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, constraint_name: constraint } = error as {
    code?: unknown;
    constraint_name?: unknown;
  };
  // Row-level security or column permissions refused it.
  if (code === "42501") return new TaskError("not-allowed");
  // A reference to a row that isn't in the caller's house, or no longer exists.
  if (code === "23503") return new TaskError("not-found");
  if (code === "23514" && typeof constraint === "string") {
    if (INPUT_CHECKS.includes(constraint)) return new TaskError("invalid");
    if (TIME_CHECKS.includes(constraint)) return new TaskError("bad-times");
    // The trigger on task and event photos (migration 0018).
    if (constraint === "photos_at_most_ten") return new TaskError("too-many-photos");
  }
  return null;
}

/** Runs a database step, turning the database's refusals into tasks errors. */
export async function refusalsAsTaskErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
