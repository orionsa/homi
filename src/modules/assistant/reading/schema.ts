import { z } from "zod";

/**
 * What the AI must answer about one message (spec 016, research R1, R2;
 * contracts/assistant.md). It says what was written, and Homi's own rules work
 * out what it means.
 *
 * Every field is always there, and "not said" is a value: some providers
 * handle optional fields badly. People, lists, categories and stores are the
 * labels Homi sent ("m1", "c3"), never ids.
 */

const label = z.string();

export const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const daySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("not-said") }),
  /** "today" is 0, "tomorrow" 1, "yesterday" -1. */
  z.strictObject({ kind: z.literal("in-days"), days: z.int().min(-366).max(366) }),
  z.strictObject({
    kind: z.literal("weekday"),
    weekday: z.enum(WEEKDAYS),
    /** Only when the message says it's in the week after this one. */
    nextWeek: z.boolean(),
  }),
  /** `year` is 0 when it isn't written. */
  z.strictObject({ kind: z.literal("date"), day: z.int(), month: z.int(), year: z.int() }),
]);
export type ReadDay = z.infer<typeof daySchema>;

const timeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("not-said") }),
  z.strictObject({
    kind: z.literal("at"),
    hour: z.int().min(0).max(24),
    minute: z.int().min(0).max(59),
    part: z.enum(["morning", "afternoon", "evening", "night", "not-said"]),
  }),
  /** "in an hour", "in 20 minutes". */
  z.strictObject({ kind: z.literal("in-minutes"), minutes: z.int().min(1).max(1440) }),
]);
export type ReadTime = z.infer<typeof timeSchema>;

const whoSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("not-said") }),
  z.strictObject({ kind: z.literal("me") }),
  /** One member, or every member the name could mean. */
  z.strictObject({ kind: z.literal("members"), members: z.array(label) }),
  z.strictObject({ kind: z.literal("unknown"), name: z.string() }),
]);
export type ReadWho = z.infer<typeof whoSchema>;

const jobSchema = z.strictObject({
  kind: z.literal("job"),
  title: z.string(),
  day: daySchema,
  time: timeSchema,
  /** A meeting or a visit, which has a time even when it isn't written. */
  isVisit: z.boolean(),
  assignee: whoSchema,
  forWhom: whoSchema,
});
const itemsSchema = z.strictObject({
  kind: z.literal("items"),
  /** A list's label, "not-said", or "unknown" for a list the house doesn't have. */
  list: label,
  /** One item each, a number last: "bread 2". */
  lines: z.array(z.string()),
});
const expenseSchema = z.strictObject({
  kind: z.literal("expense"),
  /** The amount exactly as the message writes it, or "". */
  amountWritten: z.string(),
  /** The same amount in digits, "85.50", or "". */
  amount: z.string(),
  currency: z.enum(["ILS", "other", "not-said"]),
  /** One category when it's clear, the likely ones when it isn't, none when nothing fits. */
  categories: z.array(label),
  must: z.enum(["yes", "no", "not-said"]),
  paidBy: whoSchema,
  day: daySchema,
  /** A store's label, or "none". */
  store: label,
  description: z.string(),
});
const notSupportedSchema = z.strictObject({
  kind: z.literal("not-supported"),
  what: z.enum(["event", "question", "change", "repeat", "other"]),
});

export const thingSchema = z.discriminatedUnion("kind", [
  jobSchema,
  itemsSchema,
  expenseSchema,
  notSupportedSchema,
]);
export const readingSchema = z.strictObject({
  /** Whether the message answers the open question Homi sent with it. */
  answersQuestion: z.boolean(),
  things: z.array(thingSchema),
});

export type ReadJob = z.infer<typeof jobSchema>;
export type ReadItems = z.infer<typeof itemsSchema>;
export type ReadExpense = z.infer<typeof expenseSchema>;
export type Thing = z.infer<typeof thingSchema>;
export type Reading = z.infer<typeof readingSchema>;

/**
 * The same as a JSON schema for the provider, in the words every provider
 * knows: `anyOf` for a choice, `enum` for a fixed value, and no number limits.
 * Zod checks all of them again when the answer comes.
 */
export function readingJsonSchema(): unknown {
  return simplified(z.toJSONSchema(readingSchema));
}

const LEFT_OUT = new Set(["$schema", "minimum", "maximum"]);

function simplified(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(simplified);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, inner]): [string, unknown][] => {
      if (LEFT_OUT.has(name)) return [];
      if (name === "const") return [["enum", [inner]]];
      return [[name === "oneOf" ? "anyOf" : name, simplified(inner)]];
    }),
  );
}
