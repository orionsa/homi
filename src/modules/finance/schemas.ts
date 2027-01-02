import { z } from "zod";

import { isSingleEmoji } from "@/lib/emoji";
import { COLUMN_ROLES, nameKey, TABLE_KINDS } from "@/lib/sheet-import";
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

/**
 * What the dashboard compares the picked month with (spec 009, research
 * R13): "month", the previous month (the default), or "year", the same month
 * last year.
 */
export const compareSchema = z.enum(["month", "year"]);
export type Compare = z.infer<typeof compareSchema>;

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

/**
 * An amount as it comes in: agorot from code, or the text a person typed
 * (read by `parseShekels`). Either way it ends as agorot, ₪0.01 to
 * ₪9,999,999.99 (AC-1.3).
 */
export const amountSchema = z.union([agorotSchema, typedAmountSchema]);

/** "No payment method" comes from a form as an empty choice. */
const optionalPaymentMethodSchema = z.preprocess(
  (value) => (value === "" ? null : value),
  paymentMethodSchema.nullable(),
);

/** The members an expense is for (any members, kids included; FR-005: never counted). */
const forWhomSchema = idSchema
  .array()
  .max(50)
  .transform((ids) => [...new Set(ids)]);

/**
 * A new expense (spec 003, AC-1.2–1.4; data-model.md finance.expenses).
 * Only the amount and the category are needed; `createExpense` fills the
 * rest: must, today in the house's time zone, the caller as payer, no
 * payment method.
 */
export const createExpenseSchema = z.object({
  amount: amountSchema,
  categoryId: idSchema,
  isMust: z.boolean().optional(),
  paidOn: daySchema.optional(),
  paidBy: idSchema.optional(),
  paymentMethod: optionalPaymentMethodSchema.optional(),
  description: descriptionSchema.optional(),
  forWhom: forWhomSchema.optional(),
  /** Where it was bought (User Story 7): one of the house's stores, or null for none. */
  storeId: z.preprocess((value) => (value === "" ? null : value), idSchema.nullable()).optional(),
  /** Tags on the expense (User Story 6): any number of the house's tags. */
  tagIds: idSchema
    .array()
    .max(50)
    .transform((ids) => [...new Set(ids)])
    .optional(),
});
export type CreateExpenseInput = z.input<typeof createExpenseSchema>;

/**
 * A finished shopping trip's expenses (spec 005, AC-2.5; research R4): the
 * receipt's must and not-must amounts in agorot, 0 allowed (an amount of 0
 * makes no expense). The shopping module passes the trip as the source.
 */
export const createShoppingExpensesSchema = z.object({
  tripId: idSchema,
  mustAmount: z.number().int().min(0).max(MAX_AGOROT),
  notMustAmount: z.number().int().min(0).max(MAX_AGOROT),
  /** Each expense's description (spec 005, AC-2.5); empty means none. */
  mustDescription: descriptionSchema.optional(),
  notMustDescription: descriptionSchema.optional(),
  categoryId: idSchema,
  storeId: idSchema,
  paidBy: idSchema,
  paidOn: daySchema,
});
export type CreateShoppingExpensesInput = z.input<typeof createShoppingExpensesSchema>;

/** Where an expense came from (finance.expenses.source). */
export const EXPENSE_SOURCES = ["manual", "recurring", "shopping", "task"] as const;
export const expenseSourceSchema = z.enum(EXPENSE_SOURCES);
export type ExpenseSource = z.infer<typeof expenseSourceSchema>;

/**
 * `createExpense`'s optional third argument (spec 007, research R9): the
 * record of another module an expense came from. Only "task" goes through
 * `createExpense`; shopping has its own command, bills are finance's own.
 */
export const expenseOriginSchema = z.object({
  source: z.literal("task"),
  sourceId: idSchema,
});
export type ExpenseOrigin = z.input<typeof expenseOriginSchema>;

/** Changing an expense (AC-1.6): any of its fields; what isn't given stays as it is. */
export const updateExpenseSchema = createExpenseSchema.partial();
export type UpdateExpenseInput = z.input<typeof updateExpenseSchema>;

/** finance.recurring_expenses.name and finance.incomes.name: 1–60 characters, normalised. */
export const billNameSchema = nameSchema(60);

export const frequencySchema = z.enum(["monthly", "bimonthly", "yearly"]);
export const countingSchema = z.enum(["paid_month", "spread"]);
export const spreadSideSchema = z.enum(["before", "from_payment"]);

/**
 * A new recurring bill (spec 003, AC-3.1; data-model.md
 * finance.recurring_expenses and its versions). How it's counted defaults by
 * frequency: spread for every 2 months, in the month paid for monthly and
 * yearly. A spread bill covers the months before its payment unless told
 * otherwise. The amount is per payment (research R7).
 */
export const createBillSchema = z
  .object({
    name: billNameSchema,
    amount: amountSchema,
    categoryId: idSchema,
    isMust: z.boolean().optional(),
    payerId: idSchema.optional(),
    paymentMethod: optionalPaymentMethodSchema.optional(),
    frequency: frequencySchema,
    firstDueOn: daySchema,
    endsOn: daySchema.nullable().optional(),
    isFixed: z.boolean(),
    counting: countingSchema.optional(),
    spreadSide: spreadSideSchema.nullable().optional(),
  })
  .transform((bill) => {
    const counting = bill.counting ?? (bill.frequency === "bimonthly" ? "spread" : "paid_month");
    return {
      ...bill,
      counting,
      spreadSide: counting === "spread" ? (bill.spreadSide ?? "before") : null,
      endsOn: bill.endsOn ?? null,
    };
  })
  .refine((bill) => bill.endsOn === null || bill.endsOn >= bill.firstDueOn, {
    message: "The end date can't be before the first payment",
    path: ["endsOn"],
  });
export type CreateBillInput = z.input<typeof createBillSchema>;

/**
 * Confirming one payment of a bill (AC-3.3, AC-3.7): when it was paid, how
 * much (for "just this one" or the real amount of a variable bill), and for
 * a variable bill the months it covers.
 */
export const confirmPeriodSchema = z.object({
  paidOn: daySchema.optional(),
  amount: amountSchema.optional(),
  coversFrom: monthSchema.optional(),
  coversMonths: z.number().int().min(1).max(12).optional(),
});
export type ConfirmPeriodInput = z.input<typeof confirmPeriodSchema>;

/** "Just this one" or "from now on" (FR-016, AC-1.8, AC-3.8, AC-4.4). */
export const scopeSchema = z.enum(["this", "from-now-on"]);
export type Scope = z.infer<typeof scopeSchema>;

/**
 * Changing a recurring bill (spec 003, AC-3.8, AC-3.9, AC-4.8): its amount,
 * category, must, payer and payment method change for one payment or from
 * one payment on; its name and end date change the bill itself. An end date
 * of null means it never ends.
 */
export const updateBillSchema = z.object({
  name: billNameSchema.optional(),
  endsOn: daySchema.nullable().optional(),
  amount: amountSchema.optional(),
  categoryId: idSchema.optional(),
  isMust: z.boolean().optional(),
  payerId: idSchema.optional(),
  paymentMethod: optionalPaymentMethodSchema.optional(),
});
export type UpdateBillInput = z.input<typeof updateBillSchema>;

/** Whose income: a member's id, or null for the household (child allowance). Empty means household. */
const incomeOwnerSchema = z.preprocess(
  (value) => (value === "" || value === "household" ? null : value),
  idSchema.nullable(),
);

/**
 * New recurring income (spec 003, AC-4.1; data-model.md finance.incomes):
 * a name, a monthly amount, whose (an adult or the household), a start
 * month and an optional end month.
 */
export const createRecurringIncomeSchema = z
  .object({
    name: billNameSchema,
    amount: amountSchema,
    memberId: incomeOwnerSchema,
    startsMonth: monthSchema,
    endsMonth: monthSchema.nullable().optional(),
  })
  .transform((income) => ({ ...income, endsMonth: income.endsMonth ?? null }))
  .refine((income) => income.endsMonth === null || income.endsMonth >= income.startsMonth, {
    message: "The end month can't be before the start",
    path: ["endsMonth"],
  });
export type CreateRecurringIncomeInput = z.input<typeof createRecurringIncomeSchema>;

/** Changing recurring income (AC-4.4, AC-4.6): name, whose, end month, and the amount with a scope. */
export const updateRecurringIncomeSchema = z.object({
  name: billNameSchema.optional(),
  memberId: incomeOwnerSchema.optional(),
  endsMonth: monthSchema.nullable().optional(),
  amount: amountSchema.optional(),
});

/** One-off income (AC-4.3): an amount, the date (today by default), whose, a description. */
export const oneOffIncomeSchema = z.object({
  amount: amountSchema,
  receivedOn: daySchema.optional(),
  memberId: incomeOwnerSchema.optional(),
  description: descriptionSchema.optional(),
});
export type OneOffIncomeInput = z.input<typeof oneOffIncomeSchema>;

/** Changing one income entry (AC-4.4, AC-4.5); a recurring month's entry keeps its month and owner. */
export const updateIncomeEntrySchema = oneOffIncomeSchema.partial();

/** A refund (spec 003, AC-5.1; data-model.md finance.refunds): amount, date received, description. */
export const refundSchema = z.object({
  amount: amountSchema,
  receivedOn: daySchema.optional(),
  description: descriptionSchema.optional(),
});
export type RefundInput = z.input<typeof refundSchema>;
export const updateRefundSchema = refundSchema.partial();

/**
 * A category's look (AC-7.2): one emoji and one of the 24 category colours
 * (decision #91: 1–12 are the member colours, 13–24 lighter ones), unique in
 * the house.
 */
export const categoryEmojiSchema = z
  .string()
  .trim()
  .refine((emoji) => isSingleEmoji(emoji), { message: "One emoji only." });
export const CATEGORY_COLOR_COUNT = 24;
export const categoryColorSchema = z.coerce.number().int().min(1).max(CATEGORY_COLOR_COUNT);

/** A new category (AC-7.2): a name (1–30 characters), an emoji and a colour. */
export const createCategorySchema = z.object({
  name: categoryNameSchema,
  emoji: categoryEmojiSchema,
  color: categoryColorSchema,
});
export const updateCategorySchema = createCategorySchema.partial();

/**
 * "Money basics" (spec 003, AC-8.2, AC-8.3): a monthly contribution per adult
 * and the common bills, each with an amount and its settings. Lines with no
 * amount are ignored.
 */
const filledAmountSchema = z
  .string()
  .transform((text) => text.trim())
  .pipe(z.union([z.literal("").transform(() => null), typedAmountSchema]));

export const moneyBasicsSchema = z.object({
  contributions: z
    .array(z.object({ memberId: idSchema, name: billNameSchema, amount: filledAmountSchema }))
    .max(50),
  bills: z
    .array(
      z.object({
        name: billNameSchema,
        amount: filledAmountSchema,
        categoryId: idSchema,
        frequency: frequencySchema,
        isFixed: z.boolean(),
        counting: countingSchema,
        spreadSide: spreadSideSchema.nullable(),
        firstDueOn: daySchema,
      }),
    )
    .max(20),
});
export type MoneyBasicsInput = z.input<typeof moneyBasicsSchema>;

/** A category's monthly budget from this month on (spec 009, AC-1.2): ₪0.01 up, as an expense's amount. */
export const setBudgetSchema = z.object({
  categoryId: idSchema,
  amount: amountSchema,
});
export type SetBudgetInput = z.input<typeof setBudgetSchema>;

/** Ending a category's budget from this month on (spec 009, AC-1.4). */
export const removeBudgetSchema = z.object({ categoryId: idSchema });

/** The most rows one import can hold (spec 015, research R6); a month has about 100. */
export const MAX_IMPORT_ROWS = 1_000;

/** One of the house's categories, or one of the import's new ones. */
const importCategorySchema = z.union([
  z.strictObject({ id: idSchema }),
  z.strictObject({ ref: z.string().min(1).max(50) }),
]);
export type ImportCategory = z.infer<typeof importCategorySchema>;

/** An old name as it's remembered, and the same however it was typed. */
const oldNameSchema = z.string().transform(nameKey);
const skippedSchema = z.literal("skip");

const importLayoutSchema = z.object({
  titles: z.string().min(1).max(2_000),
  kind: z.enum(TABLE_KINDS),
  columns: importColumnsSchema(),
});
export type ImportLayout = z.infer<typeof importLayoutSchema>;

/** finance.import_layouts.columns: which column of a table holds what. Checked when written and read. */
export function importColumnsSchema() {
  return z.partialRecord(z.enum(COLUMN_ROLES), z.number().int().min(0).max(1_000));
}

const importMatchSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("category"),
    oldName: oldNameSchema,
    to: z.union([skippedSchema, importCategorySchema]),
  }),
  z.object({ kind: z.literal("must"), oldName: oldNameSchema, isMust: z.boolean() }),
  z.object({
    kind: z.literal("income"),
    oldName: oldNameSchema,
    to: z.union([skippedSchema, z.strictObject({ memberId: idSchema.nullable() })]),
  }),
]);
export type ImportMatch = z.infer<typeof importMatchSchema>;

/** What the page asks to be reminded of: its tables' titles and its old names (spec 015, AC-6.1, AC-6.2). */
export const importAnswersAskedSchema = z.object({
  titles: z.string().max(2_000).array().max(50),
  names: z
    .object({ kind: z.enum(["category", "must", "income"]), oldName: oldNameSchema })
    .array()
    .max(3_000),
});
export type ImportAnswersAsked = z.input<typeof importAnswersAskedSchema>;

/**
 * One past month from an old spreadsheet (spec 015, contracts/import.md). A row
 * has only a day, so it can't be in another month; whether the month has that
 * day, and whether it's over, `importMoney` checks, as it knows today's date.
 */
export const importSchema = z
  .object({
    /** Made by the page, so that sending it twice adds nothing. */
    id: idSchema,
    spreadsheet: z.object({
      fileId: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
      name: z.string().trim().min(1).max(200),
    }),
    month: monthSchema,
    payerId: idSchema,
    newCategories: z.object({ ref: z.string().min(1).max(50), name: categoryNameSchema }).array(),
    expenses: z
      .object({
        amount: agorotSchema,
        day: z.number().int().min(1).max(31),
        category: importCategorySchema,
        isMust: z.boolean(),
        description: descriptionSchema,
      })
      .array(),
    incomes: z
      .object({
        amount: agorotSchema,
        /** Whose, or null for the household's. */
        memberId: idSchema.nullable(),
        description: descriptionSchema,
      })
      .array(),
    layouts: importLayoutSchema.array().max(50),
    matches: importMatchSchema.array().max(3_000),
  })
  .refine(({ expenses, incomes }) => expenses.length + incomes.length > 0, { message: "No rows" })
  .refine(
    ({ newCategories, expenses }) => {
      // Each new category has one ref, and is there because an expense needs it.
      const used = new Set(expenses.map(({ category }) => ("ref" in category ? category.ref : "")));
      const refs = new Set(newCategories.map(({ ref }) => ref));
      return refs.size === newCategories.length && [...refs].every((ref) => used.has(ref));
    },
    { message: "New categories and their expenses don't fit" },
  );
export type ImportInput = z.input<typeof importSchema>;
