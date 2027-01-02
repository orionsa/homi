import { z } from "zod";

import { isDay } from "@/lib/months";

/**
 * The assistant module's own shapes (spec 016, data-model.md). What the AI
 * answers is in reading/schema.ts.
 */

export const idSchema = z.uuid();

const daySchema = z.string().refine(isDay);
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** Whole agorot, as everywhere (constitution III). */
const agorotSchema = z.int().positive();

/** A to-do or an appointment that may still miss its people or its time. */
const taskDraftSchema = z.strictObject({
  kind: z.literal("task"),
  title: z.string(),
  day: daySchema.nullable(),
  time: timeSchema.nullable(),
  assigneeId: idSchema.nullable(),
  forWhom: z.array(idSchema),
});
const itemsDraftSchema = z.strictObject({
  kind: z.literal("items"),
  listId: idSchema.nullable(),
  lines: z.array(z.string()),
});
const expenseDraftSchema = z.strictObject({
  kind: z.literal("expense"),
  amount: agorotSchema.nullable(),
  categoryId: idSchema.nullable(),
  isMust: z.boolean(),
  paidBy: idSchema,
  paidOn: daySchema,
  storeId: idSchema.nullable(),
  description: z.string().nullable(),
});
export const draftSchema = z.discriminatedUnion("kind", [
  taskDraftSchema,
  itemsDraftSchema,
  expenseDraftSchema,
]);
export type TaskDraft = z.infer<typeof taskDraftSchema>;
export type ItemsDraft = z.infer<typeof itemsDraftSchema>;
export type ExpenseDraft = z.infer<typeof expenseDraftSchema>;
/** Something a message asked for, with the house's own ids. */
export type Draft = z.infer<typeof draftSchema>;

/** One thing the bot has to ask before it can add a draft (AC-3.1, AC-3.2, AC-2.2). */
const missingSchema = z.discriminatedUnion("asksFor", [
  z.strictObject({ asksFor: z.literal("amount"), otherCurrency: z.boolean() }),
  z.strictObject({ asksFor: z.literal("confirm_amount"), amount: agorotSchema }),
  z.strictObject({ asksFor: z.literal("category"), options: z.array(idSchema) }),
  z.strictObject({
    asksFor: z.literal("person"),
    part: z.enum(["assignee", "forWhom", "paidBy"]),
    /** The name as written, when nobody in the house has it. */
    name: z.string().nullable(),
    options: z.array(idSchema),
  }),
  z.strictObject({ asksFor: z.literal("time") }),
  z.strictObject({ asksFor: z.literal("list"), options: z.array(idSchema) }),
]);
export type Missing = z.infer<typeof missingSchema>;

/** A draft with everything still to ask about it, in order. */
const waitingThingSchema = z.strictObject({
  draft: draftSchema,
  missing: z.array(missingSchema).min(1),
});
export type WaitingThing = z.infer<typeof waitingThingSchema>;

/** What an open question keeps (assistant.open_questions.waiting): the first one's first is asked now. */
export const waitingSchema = z.array(waitingThingSchema).min(1);

/** What the bot has to say besides what it added. Codes only: they're kept, words aren't (AC-5.7). */
export const NOTE_CODES = [
  "examples",
  "cannot",
  "cannot_event",
  "cannot_question",
  "cannot_change",
  "cannot_repeat",
  "no_tasks",
  "no_shopping",
  "no_money",
  "no_list",
  "not_understood",
  "dropped",
  "late",
  "only_text",
  "too_many",
  "failed",
  "limit",
] as const;
export type NoteCode = (typeof NOTE_CODES)[number];
/** `what` names the thing in the answer that's sent now, and is never kept. */
export type Note = { code: NoteCode; what?: string };
