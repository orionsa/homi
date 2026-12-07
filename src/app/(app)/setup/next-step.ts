import type { SetupStep } from "@/modules/identity";

/**
 * Where the guided steps go next (spec 002, US1): after "you", the members
 * step for an admin who hasn't finished it, otherwise home.
 */
export function afterYouStep(steps: SetupStep[]): "/setup/members" | "/" {
  return steps.includes("members") ? "/setup/members" : "/";
}

/** Only these two addresses are ever followed from a form (never a value someone typed). */
export function safeNextStep(value: unknown): "/setup/members" | "/" {
  return value === "/setup/members" ? "/setup/members" : "/";
}
