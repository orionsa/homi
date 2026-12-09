import type { SetupStep } from "@/modules/identity";

/**
 * Where the guided steps go next (spec 002, US1; spec 003, AC-8.1): after
 * "you", the members step for an admin who hasn't finished it; after the
 * members step, "Money basics" while money is released and it isn't
 * finished; otherwise home.
 */
export type NextStep = "/setup/members" | "/setup/money" | "/";

export function afterYouStep(steps: SetupStep[]): NextStep {
  if (steps.includes("members")) return "/setup/members";
  return steps.includes("money") ? "/setup/money" : "/";
}

export function afterMembersStep(steps: SetupStep[]): NextStep {
  return steps.includes("money") ? "/setup/money" : "/";
}

/** Only these addresses are ever followed from a form (never a value someone typed). */
export function safeNextStep(value: unknown): NextStep {
  return value === "/setup/members" || value === "/setup/money" ? value : "/";
}

/** How many guided steps a new house has: 3, or 4 with "Money basics". */
export function stepCount(financeReleased: boolean): number {
  return financeReleased ? 4 : 3;
}

/** The steps to offer: "Money basics" only while money is released (spec 003, R13). */
export function visibleSteps(steps: SetupStep[], financeReleased: boolean): SetupStep[] {
  return financeReleased ? steps : steps.filter((step) => step !== "money");
}
