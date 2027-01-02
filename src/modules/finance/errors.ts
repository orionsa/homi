/**
 * Why the finance module refused something (spec 003,
 * contracts/finance-module.md). Pages and actions translate the code
 * (messages/*.json "financeErrors"); the person never sees database text.
 */
export const FINANCE_ERROR_CODES = [
  /** No active member with a login: a newcomer or a removed member. */
  "not-allowed",
  /** The record isn't in the caller's house, doesn't exist, or the month isn't a due month of the bill. */
  "not-found",
  /** A payer, income owner or "for whom" who isn't an active member of the house. */
  "invalid-member",
  /** The refunds would add up to more than the expense (AC-5.2); carries what's left. */
  "refund-too-large",
  /** The expense's new amount is lower than its refunds (AC-5.6). */
  "below-refunds",
  /** A category, store or tag name already in use, ignoring case (AC-6.5, AC-7.6). */
  "name-taken",
  /** Deleting a category with expenses or bills without saying where to move them (AC-7.5). */
  "category-in-use",
  /** Deleting a tag that's on an expense; archive it instead (AC-6.7). */
  "tag-in-use",
  /** Restoring an expense whose bill period was paid again meanwhile (research R10). */
  "paid-again",
  /** A shopping trip whose expenses were already saved (spec 005, research R4). */
  "already-recorded",
  /** Removing a budget from a category that has none this month (spec 009, AC-1.4). */
  "no-budget",
  /** Another of the house's categories has this colour (decision #91). */
  "color-taken",
  /** The house already has 24 categories, one per colour (decision #91). */
  "too-many-categories",
  /** An import's month isn't over yet (spec 015, AC-1.5). */
  "month-not-over",
  /** An import's month is more than ten years back (spec 015, FR-006). */
  "too-old",
  /** More rows than one import can hold (spec 015, research R6). */
  "too-many-rows",
  /** An import's category was deleted meanwhile; carries which (spec 015). */
  "category-gone",
  /** An import that was saved already, and undone since (spec 015). */
  "import-undone",
  /** The input doesn't meet the rules (an amount, a length, a date …). */
  "invalid",
] as const;

export type FinanceErrorCode = (typeof FINANCE_ERROR_CODES)[number];

export class FinanceError extends Error {
  constructor(
    readonly code: FinanceErrorCode,
    /** For "refund-too-large": how much can still be refunded, in agorot. */
    readonly remaining?: number,
    /** For "category-gone": the ids of the categories that aren't there. */
    readonly categoryIds?: readonly string[],
  ) {
    super(`Finance: ${code}`);
    this.name = "FinanceError";
  }
}

export function isFinanceError(error: unknown): error is FinanceError {
  return error instanceof FinanceError;
}

/** The unique indexes on names (migration 0012): a clash there means the name is taken. */
const NAME_INDEXES = ["categories_name_once", "stores_name_once", "tags_name_once"];

/**
 * The finance error a database error stands for, or null for anything else,
 * which is then thrown as it is: a real fault, not a refusal. The commit-time
 * check on an expense's months (HOMI_EXPENSE_MONTHS) is deliberately left
 * that way: it means the module itself got a number wrong, and that must fail
 * loudly (research R3).
 */
export function fromDatabaseError(error: unknown): FinanceError | null {
  if (typeof error !== "object" || error === null) return null;
  const {
    code,
    message,
    constraint_name: constraint,
  } = error as {
    code?: unknown;
    message?: unknown;
    constraint_name?: unknown;
  };
  if (typeof message === "string" && message.includes("HOMI_EXPENSE_MONTHS")) return null;
  // Row-level security or column permissions refused it.
  if (code === "42501") return new FinanceError("not-allowed");
  if (code === "23505" && typeof constraint === "string" && NAME_INDEXES.includes(constraint)) {
    return new FinanceError("name-taken");
  }
  // One colour per category (migration 0033, decision #91).
  if (code === "23505" && constraint === "categories_color_once") {
    return new FinanceError("color-taken");
  }
  // A table's own check (an amount, a length, a month …).
  if (code === "23514") return new FinanceError("invalid");
  return null;
}

/** Runs a database step, turning the database's refusals into finance errors. */
export async function refusalsAsFinanceErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
