/**
 * Why the assistant module refused something on a screen (spec 016,
 * contracts/assistant.md). Actions translate the code; the person never sees
 * database text.
 */
export const ASSISTANT_ERROR_CODES = [
  /** No active adult with a login: a newcomer, a removed member. */
  "not_allowed",
  /** Turning the assistant on or off is for admins (AC-1.2). */
  "not_admin",
  /** The house hasn't turned the assistant on (AC-1.3). */
  "off",
] as const;

export type AssistantErrorCode = (typeof ASSISTANT_ERROR_CODES)[number];

export class AssistantError extends Error {
  constructor(readonly code: AssistantErrorCode) {
    super(`Assistant: ${code}`);
    this.name = "AssistantError";
  }
}

export const isAssistantError = (error: unknown): error is AssistantError =>
  error instanceof AssistantError;

/** Runs a database step, turning the database's own "not allowed" into an assistant error. */
export async function refusalsAsAssistantErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    const refused = (error as { code?: unknown } | null)?.code === "42501";
    throw refused ? new AssistantError("not_allowed") : error;
  }
}
