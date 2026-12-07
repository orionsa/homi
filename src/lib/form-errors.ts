import { ZodError } from "zod";

import { isIdentityError, type IdentityErrorCode } from "@/modules/identity";

/**
 * What a form shows when saving is refused (spec 002). The identity module's
 * refusal codes, and "invalid" for input that fails its checks; each is a
 * translated message in messages/*.json "identityErrors". Anything else is a
 * real fault and is thrown on, to the friendly error page.
 */
export type FormError = IdentityErrorCode | "photo";

export function formErrorOf(error: unknown): IdentityErrorCode {
  if (isIdentityError(error)) return error.code;
  if (error instanceof ZodError) return "invalid";
  throw error;
}
