/**
 * Why the identity module refused something (spec 002,
 * contracts/identity-module.md). Pages and actions translate the code; the
 * person never sees database text.
 */
export const IDENTITY_ERROR_CODES = [
  /** The role may not do this. */
  "not-allowed",
  /** Creating a house without being on the allowlist. */
  "not-on-allowlist",
  /** Creating or joining while already a member of a house. */
  "already-in-house",
  /** Any invite link that doesn't work, whatever the reason (FR-008). */
  "invite-invalid",
  /** The change would leave the house without an admin. */
  "last-admin",
  /** The only member with a login tries to leave. */
  "only-login",
  /** The typed house name doesn't match when deleting. */
  "name-mismatch",
  /** The house can't be restored by this person, whatever the reason. */
  "not-restorable",
  /** The input doesn't meet the rules (too long, a date in the future …). */
  "invalid",
] as const;

export type IdentityErrorCode = (typeof IDENTITY_ERROR_CODES)[number];

export class IdentityError extends Error {
  constructor(readonly code: IdentityErrorCode) {
    super(`Identity: ${code}`);
    this.name = "IdentityError";
  }
}

export function isIdentityError(error: unknown): error is IdentityError {
  return error instanceof IdentityError;
}

/** The database's own refusals (migrations 0006–0010) and what they mean here. */
const DATABASE_CODES: Record<string, IdentityErrorCode> = {
  HOMI_NOT_ALLOWED: "not-allowed",
  HOMI_NOT_ON_ALLOWLIST: "not-on-allowlist",
  HOMI_ALREADY_IN_HOUSE: "already-in-house",
  HOMI_INVITE_INVALID: "invite-invalid",
  HOMI_LAST_ADMIN: "last-admin",
  HOMI_ONLY_LOGIN: "only-login",
  HOMI_NOT_RESTORABLE: "not-restorable",
  HOMI_INVALID: "invalid",
};

/**
 * The identity error a database error stands for, or null for anything else
 * (which is then thrown as it is: a real fault, not a refusal).
 */
export function fromDatabaseError(error: unknown): IdentityError | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, message } = error as { code?: unknown; message?: unknown };
  const named = typeof message === "string" ? /^(HOMI_[A-Z_]+):/.exec(message)?.[1] : undefined;
  if (named && DATABASE_CODES[named]) return new IdentityError(DATABASE_CODES[named]);
  // Row-level security or column permissions refused it.
  if (code === "42501") return new IdentityError("not-allowed");
  // A table's own check (length, range, kids-only birth date …).
  if (code === "23514") return new IdentityError("invalid");
  return null;
}

/** Runs a database step, turning the database's refusals into identity errors. */
export async function refusalsAsIdentityErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
