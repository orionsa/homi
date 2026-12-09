import { z } from "zod";

import { MAX_AGOROT, parseShekels } from "@/lib/money";
import { isDay, isMonth } from "@/lib/months";

/**
 * The finance module's shared input checks (spec 003, data-model.md; research
 * R1, R4, R11). Every value from a request is checked with these before use;
 * the database checks the same limits again.
 */

/** An amount in agorot, as the module passes it around: ₪0.01 to ₪9,999,999.99. */
export const agorotSchema = z.number().int().min(1).max(MAX_AGOROT);

/**
 * An amount as a person typed it ("42.5", "1,250.50"), read by `parseShekels`
 * into agorot. A refused amount carries `parseShekels`' reason as its message
 * (an "amountErrors" key in messages/*.json).
 */
export const typedAmountSchema = z.string().transform((typed, context) => {
  const parsed = parseShekels(typed);
  if (parsed.ok) return parsed.agorot;
  context.addIssue({ code: "custom", message: parsed.error });
  return z.NEVER;
});

/** A month: "2027-03" (stored as its first day). */
export const monthSchema = z.string().refine(isMonth, { message: "Not a month (YYYY-MM)" });

/** A day in the house's calendar: "2027-03-31". */
export const daySchema = z.string().refine(isDay, { message: "Not a day (YYYY-MM-DD)" });

export const idSchema = z.uuid();

/** finance.expenses.payment_method and the bills' (spec clarification: optional, no default). */
export const paymentMethodSchema = z.enum(["credit_card", "cash", "bank_transfer", "other"]);
export type PaymentMethodInput = z.infer<typeof paymentMethodSchema>;

/** A name as people type it, normalised: spaces around it removed, inner runs of spaces made one (R11). */
export function normaliseName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

const nameSchema = (maxLength: number) =>
  z.string().transform(normaliseName).pipe(z.string().min(1).max(maxLength));

/** finance.categories.name: 1–30 characters, normalised. */
export const categoryNameSchema = nameSchema(30);

/** finance.stores.name: 1–40 characters, normalised. */
export const storeNameSchema = nameSchema(40);

/** finance.tags.name: 1–40 characters, normalised. */
export const tagNameSchema = nameSchema(40);

/** finance.expenses.description and the others: at most 200 characters; empty means none. */
export const descriptionSchema = z
  .string()
  .trim()
  .max(200)
  .transform((text) => (text === "" ? null : text));

/** The 14 default categories, in finance.md's order (finance.categories.default_key). */
export const DEFAULT_CATEGORY_KEYS = [
  "housing",
  "bills",
  "supermarket",
  "food_out",
  "car",
  "health",
  "kids_education",
  "home_maintenance",
  "clothes",
  "leisure",
  "subscriptions",
  "gifts_events",
  "loans",
  "other",
] as const;
export type DefaultCategoryKey = (typeof DEFAULT_CATEGORY_KEYS)[number];
