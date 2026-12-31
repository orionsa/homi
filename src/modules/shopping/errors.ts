/**
 * Why the shopping module refused something (spec 005,
 * contracts/shopping-module.md). Pages and actions translate the code
 * (messages/*.json "shoppingErrors"); the person never sees database text.
 * The codes are written with dashes, like the finance module's.
 */
export const SHOPPING_ERROR_CODES = [
  /** No active member with a login: a newcomer or a removed member. */
  "not-allowed",
  /** The list, trip or item isn't in the caller's house, or doesn't exist. */
  "not-found",
  /** A list or regular item name already in use, ignoring case (AC-3.1, AC-3.4). */
  "name-taken",
  /** The trip was finished already, by someone else or a moment ago (AC-2.9). */
  "already-finished",
  /** "Finish shopping" with nothing checked (spec, edge cases). */
  "nothing-checked",
  /** Deleting the Supermarket list, which is never deleted (AC-3.6). */
  "main-list",
  /** Changing an item of a trip that isn't the current one anymore. */
  "not-current",
  /** "I'm going shopping" while another member is going already (AC-6.1). */
  "someone-going",
  /** Finishing a trip without being the one going shopping on it (AC-2.4). */
  "not-going",
  /** Adding a list with a name over 60 characters; `line` says which (spec 014, AC-3.4). */
  "line-too-long",
  /** Adding more than 100 items at once (spec 014, AC-3.4). */
  "too-many-lines",
  /** The input doesn't meet the rules (a length, a group, an amount …). */
  "invalid",
] as const;

export type ShoppingErrorCode = (typeof SHOPPING_ERROR_CODES)[number];

export class ShoppingError extends Error {
  constructor(
    readonly code: ShoppingErrorCode,
    /** The line that is the problem (`line-too-long`). */
    readonly line?: string,
  ) {
    super(`Shopping: ${code}`);
    this.name = "ShoppingError";
  }
}

export function isShoppingError(error: unknown): error is ShoppingError {
  return error instanceof ShoppingError;
}

/** The unique indexes on names (migration 0014): a clash there means the name is taken. */
const NAME_INDEXES = ["lists_name_once", "regular_items_name_once", "trip_items_name_once"];

/**
 * The checks on what a person typed (migrations 0014 and 0015): a length, a
 * group, an amount. Only these are "invalid"; every other check (a list's
 * kind, fields set together, nobody going on a finished trip) guards the
 * module's own logic, and a refusal there is a bug that must fail loudly.
 */
const INPUT_CHECKS = [
  "lists_name_check",
  "regular_items_name_check",
  "trip_items_name_check",
  "trip_items_note_check",
  "quantity_check",
  "group_key_check",
  "receipt_amount_check",
];

/**
 * The shopping error a database error stands for, or null for anything else,
 * which is then thrown as it is: a real fault, not a refusal.
 */
export function fromDatabaseError(error: unknown): ShoppingError | null {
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
  // Row-level security or column permissions refused it.
  if (code === "42501") return new ShoppingError("not-allowed");
  if (code === "23505" && typeof constraint === "string" && NAME_INDEXES.includes(constraint)) {
    return new ShoppingError("name-taken");
  }
  // A reference to a row that isn't in the caller's house, or no longer exists.
  if (code === "23503") return new ShoppingError("not-found");
  if (code === "23514") {
    if (typeof message === "string" && message.includes("HOMI_TRIP_FINISHED")) {
      // Finishing a trip that someone else just finished (AC-2.9), or
      // changing an item of a trip finished meanwhile (migrations 0014, 0015).
      return new ShoppingError(
        message.includes("is already finished") ? "already-finished" : "not-current",
      );
    }
    if (constraint === "main_is_never_deleted") return new ShoppingError("main-list");
    if (typeof constraint === "string" && INPUT_CHECKS.includes(constraint)) {
      return new ShoppingError("invalid");
    }
  }
  return null;
}

/** Runs a database step, turning the database's refusals into shopping errors. */
export async function refusalsAsShoppingErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
