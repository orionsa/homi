import { z } from "zod";

import { isDay } from "@/lib/months";

import { REMINDERS } from "./rules/remind-at";

/**
 * The tasks module's shared input checks (spec 007, data-model.md). Every
 * value from a request is checked with these before use; the database checks
 * the same limits again (migration 0017: `tasks.is_line`, `tasks.is_text`).
 *
 * Zod counts lengths in UTF-16 units and the database in characters, so an
 * emoji counts as 2 here and 1 there: the app is slightly stricter, never
 * looser.
 */

export const idSchema = z.uuid();

/**
 * Everything either side counts as a space. JavaScript's `\s` and the
 * database's `\s` differ: the database also counts U+0085 (next line) and
 * U+001C–U+001F (separators), so those count as spaces here too (as in
 * spec 005's names). Otherwise the app would accept a line the database refuses.
 */
const SPACES = /[\s\u0085\u001c-\u001f]+/g;
const EDGE_SPACES = /^[\s\u0085\u001c-\u001f]+|[\s\u0085\u001c-\u001f]+$/g;

/** One line: "  Fix   the sink " → "Fix the sink" (`tasks.is_line`). */
export function normalizeLine(text: string): string {
  return text.replace(SPACES, " ").trim();
}

/** Several lines, trimmed at both ends only (`tasks.is_text`). */
export function trimText(text: string): string {
  return text.replace(EDGE_SPACES, "");
}

/** A required line of 1–max characters. */
const lineSchema = (maxLength: number) =>
  z.string().transform(normalizeLine).pipe(z.string().min(1).max(maxLength));

/** An optional line; empty means none (null). */
const optionalLineSchema = (maxLength: number) =>
  z
    .string()
    .transform(normalizeLine)
    .pipe(z.string().max(maxLength))
    .transform((text) => (text === "" ? null : text));

/** A required text of 1–max characters, several lines allowed. */
const textSchema = (maxLength: number) =>
  z.string().transform(trimText).pipe(z.string().min(1).max(maxLength));

/** An optional text; empty means none (null). */
const optionalTextSchema = (maxLength: number) =>
  z
    .string()
    .transform(trimText)
    .pipe(z.string().max(maxLength))
    .transform((text) => (text === "" ? null : text));

/** data-model.md `tasks.title`, `series.title`: 1–100 characters, one line. */
export const titleSchema = lineSchema(100);

/** data-model.md `tasks.description`, `series.description`: up to 2,000 characters. */
export const descriptionSchema = optionalTextSchema(2000);

/** data-model.md `tasks.location`, `series.location`, `events.location`: up to 200 characters, one line. */
export const locationSchema = optionalLineSchema(200);

/** data-model.md `tasks.decline_reason`: up to 200 characters (AC-2.4). */
export const declineReasonSchema = optionalTextSchema(200);

/** data-model.md `comments.body`: 1–1,000 characters (AC-7.1). */
export const commentBodySchema = textSchema(1000);

/** data-model.md `events.title`: 1–100 characters, one line (AC-6.1). */
export const eventTitleSchema = lineSchema(100);

/** data-model.md `events.note`: up to 2,000 characters (AC-6.1). */
export const eventNoteSchema = optionalTextSchema(2000);

/** data-model.md `event_participants.guest_name`: 1–60 characters, one line (AC-6.2). */
export const guestNameSchema = lineSchema(60);

/** A calendar day, "2026-12-14" (a to-do's due date, an all-day event). */
export const daySchema = z.string().refine(isDay, { message: "Not a day (YYYY-MM-DD)" });

/** A time of day in the house's time zone, "16:00" (24-hour). */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const TASK_TYPES = ["todo", "appointment"] as const;
export const taskTypeSchema = z.enum(TASK_TYPES);
export type TaskType = z.infer<typeof taskTypeSchema>;

export const TASK_STATUSES = ["open", "waiting", "accepted", "done", "cancelled"] as const;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

/**
 * Which words go before a renewal task's title ("Renew:", "Car test:",
 * "Warranty ends:"; spec 010, research R3).
 */
export const RENEWAL_KINDS = ["renew", "car_test", "warranty"] as const;
export type RenewalKind = (typeof RENEWAL_KINDS)[number];

export const EVENT_KINDS = ["slot", "all_day", "days"] as const;
export const eventKindSchema = z.enum(EVENT_KINDS);
export type EventKind = z.infer<typeof eventKindSchema>;

/**
 * A repeating task's rule (data-model.md `series.frequency`, `series.interval`,
 * `series.weekdays`, `series.month_day`, `series.month_week`,
 * `series.month_weekday`, `series.ends_on`, `series.end_count`; AC-9.1).
 */
export const repeatRuleSchema = z
  .object({
    frequency: z.enum(["daily", "weekly", "monthly", "yearly"]),
    interval: z.number().int().min(1).max(99).default(1),
    /** Weekly: 0 (Sunday) – 6, each once. */
    weekdays: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length, "each day once")
      .optional(),
    /** Monthly on a date: 1–31. */
    monthDay: z.number().int().min(1).max(31).optional(),
    /** Monthly on the nth weekday ("the second Tuesday"): week 1–5 and day 0–6. */
    monthWeek: z.number().int().min(1).max(5).optional(),
    monthWeekday: z.number().int().min(0).max(6).optional(),
    startsOn: daySchema,
    /** The end: never (neither), on a date, or after a number of times. */
    endsOn: daySchema.optional(),
    endCount: z.number().int().min(1).max(999).optional(),
  })
  .refine((rule) => (rule.frequency === "weekly") === (rule.weekdays !== undefined), {
    message: "weekly has its days, and only weekly",
    path: ["weekdays"],
  })
  .refine(
    (rule) =>
      rule.frequency === "monthly"
        ? (rule.monthDay === undefined) !== (rule.monthWeek === undefined)
        : rule.monthDay === undefined && rule.monthWeek === undefined,
    { message: "monthly has a date or a weekday, not both", path: ["monthDay"] },
  )
  .refine((rule) => (rule.monthWeek === undefined) === (rule.monthWeekday === undefined), {
    message: "the nth weekday has both its week and its day",
    path: ["monthWeekday"],
  })
  .refine((rule) => !(rule.endsOn !== undefined && rule.endCount !== undefined), {
    message: "one end: a date or a number of times",
    path: ["endCount"],
  })
  .refine((rule) => rule.endsOn === undefined || rule.endsOn >= rule.startsOn, {
    message: "the end is on or after the first date",
    path: ["endsOn"],
  });
export type RepeatRule = z.infer<typeof repeatRuleSchema>;

/** "For whom" (AC-1.1): any active members of the house, kids included; each once. */
export const forWhomSchema = idSchema
  .array()
  .max(50)
  .transform((ids) => [...new Set(ids)]);

/** An optional id: an id, or null (or "") for none. */
const optionalIdSchema = z.preprocess(
  (value) => (value === "" ? null : value),
  idSchema.nullable(),
);

/** An optional member: an id, or null (or "") for nobody. */
const optionalMemberSchema = optionalIdSchema;

/** A reminder choice (spec 008, AC-4.1, AC-4.3; rules/remind-at.ts). */
export const reminderSchema = z.enum(REMINDERS);

/**
 * The house's defaults for new tasks and events (spec 008, AC-4.5): "1 hour
 * before" needs a time, which not every task or event has.
 */
export const houseDefaultsSchema = z.object({
  taskReminder: reminderSchema.exclude(["hour_before"]),
  eventReminder: reminderSchema.exclude(["hour_before"]),
});
export type HouseDefaults = z.infer<typeof houseDefaultsSchema>;

/** What every task has, whatever its type (AC-1.1). */
const taskFields = {
  title: titleSchema,
  description: descriptionSchema.optional(),
  forWhom: forWhomSchema.optional(),
  /** Who does it: the caller (Accepted), another adult (Waiting), or nobody (Open). */
  assigneeId: optionalMemberSchema.optional(),
  /** The event it belongs to (AC-6.3); null or "" for none. */
  eventId: optionalIdSchema.optional(),
  /** Spec 008 (AC-4.1): when its assignee is reminded; the house's default when left out. */
  reminder: reminderSchema.optional(),
};

/** An optional end time; empty means none. */
const optionalTimeSchema = z.preprocess(
  (value) => (value === "" ? null : value),
  timeSchema.nullable(),
);

/**
 * A new task (AC-1.1–1.4, AC-3.1; data-model.md `tasks.tasks`). Only the
 * title is needed for a to-do (the type when none is given): with no
 * assignee it's Open, in the open pool. An appointment needs a date and a
 * start time on the house's clocks; its end time and place are optional.
 *
 * With `repeat` it's a repeating task (AC-9.1): the rule's first date takes
 * the place of the due date or the appointment's date, and `rotation` may
 * name the adults who take turns instead of one assignee (AC-9.4).
 */
/**
 * A repeating task's rotation (AC-9.4): the adults who take turns, in order,
 * each once.
 */
export const rotationSchema = idSchema
  .array()
  .min(1)
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length, "each adult once");

/** A new task's repeat (AC-9.1): its rule, and optionally a rotation instead of one assignee. */
const repeatFields = {
  repeat: repeatRuleSchema.optional(),
  rotation: rotationSchema.optional(),
};

export const createTaskSchema = z
  .preprocess(
    (value) =>
      typeof value === "object" && value !== null && !("type" in value)
        ? { ...value, type: "todo" }
        : value,
    z.discriminatedUnion("type", [
      z.object({
        type: z.literal("todo"),
        ...taskFields,
        ...repeatFields,
        /** A to-do's due date, in the house's time zone; none means undated. */
        dueOn: daySchema.nullable().optional(),
      }),
      z.object({
        type: z.literal("appointment"),
        ...taskFields,
        ...repeatFields,
        date: daySchema,
        startTime: timeSchema,
        endTime: optionalTimeSchema.optional(),
        location: locationSchema.optional(),
      }),
    ]),
  )
  .refine((task) => task.rotation === undefined || task.repeat !== undefined, {
    message: "a rotation is for a repeating task",
    path: ["rotation"],
  })
  .refine((task) => task.rotation === undefined || !task.assigneeId, {
    message: "a rotation or one assignee, not both",
    path: ["rotation"],
  });
export type CreateTaskInput = z.input<typeof createTaskSchema>;

/**
 * Changes to a task (AC-1.9, AC-3.3): only the fields given change, and the later
 * save wins (research R3). A change of assignee is a status change, so it
 * carries the status the person saw (`seenStatus`).
 */
export const updateTaskSchema = z.object({
  /** A new type (AC-3.3): an appointment needs a start time then. */
  type: taskTypeSchema.optional(),
  title: titleSchema.optional(),
  dueOn: daySchema.nullable().optional(),
  /** An appointment's date, start, end and place, on the house's clocks. */
  date: daySchema.optional(),
  startTime: timeSchema.optional(),
  endTime: optionalTimeSchema.optional(),
  location: locationSchema.optional(),
  /** The person confirmed dropping the time and place (an appointment becoming a to-do, AC-3.3). */
  confirmDrop: z.boolean().optional(),
  description: descriptionSchema.optional(),
  forWhom: forWhomSchema.optional(),
  assigneeId: optionalMemberSchema.optional(),
  /** Links the task to an event, or (null) unlinks it, changing nothing else (AC-6.4). */
  eventId: optionalIdSchema.optional(),
  /**
   * The event the person saw the task in, sent with "Remove from the event":
   * if it has moved to another event meanwhile, the change is refused (research R3).
   */
  seenEventId: idSchema.optional(),
  seenStatus: taskStatusSchema.optional(),
  /**
   * "From now on" only (AC-9.6): a new rule from this occurrence on (its
   * first date is the occurrence's), and a new rotation instead of one
   * assignee. The rule decides the dates then; `dueOn` and `date` are for
   * "just this one". A rotation of `null` ends the turns: the assignee
   * (or nobody) does every later occurrence.
   */
  repeat: repeatRuleSchema.optional(),
  rotation: rotationSchema.nullable().optional(),
  /** Spec 008 (AC-4.1, AC-4.7): a new reminder; its time follows the date either way. */
  reminder: reminderSchema.optional(),
});
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;

/** For an occurrence of a repeating task: "just this one" or "from now on" (AC-9.6, AC-9.7). */
export const SERIES_SCOPES = ["one", "later"] as const;
export const seriesScopeSchema = z.enum(SERIES_SCOPES);
export type SeriesScope = z.infer<typeof seriesScopeSchema>;

/**
 * Accepting or declining a task that waits for the caller (AC-2.3, AC-2.4),
 * with the status the person saw; a decline may say why.
 */
export const answerTaskSchema = z.object({
  answer: z.enum(["accept", "decline"]),
  reason: declineReasonSchema.optional(),
  seenStatus: taskStatusSchema,
});
export type AnswerTaskInput = z.input<typeof answerTaskSchema>;

/** The status the person saw, sent with every action that depends on it (research R3). */
export const seenStatusSchema = z.object({ seenStatus: taskStatusSchema });

/** The task lists (contracts/routes.md `/tasks`). */
export const TASK_VIEWS = ["mine", "open", "all", "done"] as const;
export const taskViewSchema = z.enum(TASK_VIEWS);
export type TaskView = z.infer<typeof taskViewSchema>;

/** The statuses each tab holds (AC-4.1). */
export const VIEW_STATUSES = {
  mine: ["accepted"],
  open: ["open"],
  all: ["open", "waiting", "accepted"],
  done: ["done", "cancelled"],
} as const satisfies Record<TaskView, readonly TaskStatus[]>;

/**
 * Filters on "All tasks" and "Done" (AC-4.3; research R6), as they travel in
 * the address: `?assignee=&for=&status=&type=`. A value that isn't one of
 * them is dropped rather than refused, so an old or edited link still opens.
 * `before` is the last task of the page before, for "Done"'s older pages.
 */
export const taskFiltersSchema = z
  .object({
    assignee: z.string().uuid().optional().catch(undefined),
    for: z.string().uuid().optional().catch(undefined),
    status: taskStatusSchema.optional().catch(undefined),
    type: taskTypeSchema.optional().catch(undefined),
    before: z.string().uuid().optional().catch(undefined),
  })
  .catch({});
export type TaskFilters = z.infer<typeof taskFiltersSchema>;

/** What every event has, whatever its kind (AC-6.1, AC-6.2). */
const eventFields = {
  title: eventTitleSchema,
  location: locationSchema.optional(),
  note: eventNoteSchema.optional(),
  /** Members taking part, kids included; each once. */
  participants: forWhomSchema.optional(),
  /** Guests by name, who have no account; each once. */
  guests: guestNameSchema
    .array()
    .max(50)
    .transform((names) => [...new Set(names)])
    .optional(),
  /**
   * Spec 008 (AC-4.3): when the adults taking part are reminded. Left out:
   * the house's default for a new event, and as it was for a saved one.
   */
  reminder: reminderSchema.optional(),
};

/**
 * An event (AC-6.1; data-model.md `tasks.events`), added or saved whole:
 * a time slot (a date, a start time on the house's clocks and an optional
 * end), all day on one date, or a range of days. Editing replaces every
 * field, participants and guests included (AC-6.2).
 */
export const eventInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("slot"),
    ...eventFields,
    date: daySchema,
    startTime: timeSchema,
    endTime: optionalTimeSchema.optional(),
  }),
  z.object({ kind: z.literal("all_day"), ...eventFields, date: daySchema }),
  z.object({ kind: z.literal("days"), ...eventFields, startOn: daySchema, endOn: daySchema }),
]);
export type EventInput = z.input<typeof eventInputSchema>;

/** Which events (contracts/routes.md `/events?view=`): upcoming, or past (AC-6.5). */
export const eventListSchema = z
  .object({ past: z.boolean().default(false) })
  .default({ past: false });

/** The most days the calendar asks for at once: a month's grid is at most six weeks (research R7). */
export const CALENDAR_MAX_DAYS = 42;

/** The calendar's days, first and last included (contracts/tasks-module.md `getCalendar`). */
export const calendarRangeSchema = z
  .object({ from: daySchema, to: daySchema })
  .refine(({ from, to }) => from <= to, { message: "The range ends before it starts" })
  .refine(({ from, to }) => (Date.parse(to) - Date.parse(from)) / 86_400_000 < CALENDAR_MAX_DAYS, {
    message: `At most ${CALENDAR_MAX_DAYS} days`,
  });

/**
 * What belongs in a person's own calendar (spec 013, data-model.md "Reads in
 * tasks"): the first day, and the ids of older things to keep.
 */
export const personalCalendarSchema = z.object({ from: daySchema, keep: idSchema.array() });
