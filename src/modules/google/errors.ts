/**
 * Why the google module refused something (spec 011,
 * contracts/google-module.md). Pages and actions translate the code; the
 * person never sees database or Google text. What Google itself answered is
 * a different thing: see `GoogleFailure` in rules/failure.ts.
 */
export const GOOGLE_ERROR_CODES = [
  /** No active adult with a login: a newcomer, a removed member. */
  "not_allowed",
  /** The input doesn't meet the rules, such as an account address that isn't one. */
  "invalid",
  /** The adult has no active connection to Google Drive. */
  "not_connected",
  /** No spreadsheet to keep up to date: nothing was exported to this account yet. */
  "no_spreadsheet",
  /** The house has no expense, income or bill payment yet (AC-1.5). */
  "nothing_to_export",
  /** The house's money starts over ten years ago: usually a mistyped year. */
  "too_many_months",
  /** An export or a refresh of this adult is already going. */
  "already_running",
] as const;

export type GoogleErrorCode = (typeof GOOGLE_ERROR_CODES)[number];

export class GoogleError extends Error {
  constructor(readonly code: GoogleErrorCode) {
    super(`Google: ${code}`);
    this.name = "GoogleError";
  }
}

export function isGoogleError(error: unknown): error is GoogleError {
  return error instanceof GoogleError;
}

/** The two connection tables' checks that an account's address is one. */
const EMAIL_CHECKS = new Set([
  "drive_connections_google_email_check",
  "calendar_connections_google_email_check",
]);

/**
 * The google error a database error stands for, or null for anything else,
 * which is then thrown as it is: a real fault, not a refusal.
 */
export function fromDatabaseError(error: unknown): GoogleError | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, constraint_name: constraint } = error as {
    code?: unknown;
    constraint_name?: unknown;
  };
  // Row-level security, or one of the schema's functions, refused it.
  if (code === "42501") return new GoogleError("not_allowed");
  // Two starts at the same moment: the database lets one of them in.
  if (code === "23505" && constraint === "export_runs_one_running") {
    return new GoogleError("already_running");
  }
  if (code === "23514" && constraint !== undefined && EMAIL_CHECKS.has(String(constraint))) {
    return new GoogleError("invalid");
  }
  return null;
}

/** Runs a database step, turning the database's refusals into google errors. */
export async function refusalsAsGoogleErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
