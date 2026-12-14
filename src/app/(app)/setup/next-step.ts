import type { SetupStep } from "@/modules/identity";

/**
 * Where the guided steps go next (spec 002, US1; spec 003, AC-8.1; spec 005,
 * R9): "you" → the members step → "Money basics" → "Shopping", skipping a
 * step that's finished (or, for the members step on, not the caller's) and
 * a step whose feature isn't released; after the last, home.
 */
export type NextStep = "/setup/members" | "/setup/money" | "/setup/shopping" | "/";

/** Which features with a setup step are released ("Shopping" needs money too). */
export type SetupReleases = { finance: boolean; shopping: boolean };

const GUIDED: readonly { step: SetupStep; path: NextStep }[] = [
  { step: "members", path: "/setup/members" },
  { step: "money", path: "/setup/money" },
  { step: "shopping", path: "/setup/shopping" },
];

/** The first of the guided steps after `after` that's still to do, or home. */
function nextAfter(steps: SetupStep[], after: SetupStep): NextStep {
  const from = after === "you" ? 0 : GUIDED.findIndex((each) => each.step === after) + 1;
  return GUIDED.slice(from).find((each) => steps.includes(each.step))?.path ?? "/";
}

export function afterYouStep(steps: SetupStep[]): NextStep {
  return nextAfter(steps, "you");
}

export function afterMembersStep(steps: SetupStep[]): NextStep {
  return nextAfter(steps, "members");
}

export function afterMoneyStep(steps: SetupStep[]): NextStep {
  return nextAfter(steps, "money");
}

/** Only these addresses are ever followed from a form (never a value someone typed). */
export function safeNextStep(value: unknown): NextStep {
  return GUIDED.find((each) => each.path === value)?.path ?? "/";
}

/** How many guided steps a new house has: 3, 4 with "Money basics", 5 with "Shopping". */
export function stepCount(released: SetupReleases): number {
  return 3 + (released.finance ? 1 : 0) + (released.finance && released.shopping ? 1 : 0);
}

/**
 * The steps to offer: "Money basics" only while money is released (spec 003,
 * R13), "Shopping" only while shopping is (spec 005, AC-8.4).
 */
export function visibleSteps(steps: SetupStep[], released: SetupReleases): SetupStep[] {
  return steps.filter(
    (step) =>
      (step !== "money" || released.finance) &&
      (step !== "shopping" || (released.finance && released.shopping)),
  );
}
