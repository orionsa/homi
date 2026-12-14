import { describe, expect, it } from "vitest";

import {
  afterMembersStep,
  afterMoneyStep,
  afterYouStep,
  safeNextStep,
  stepCount,
  visibleSteps,
} from "./next-step";

const moneyOnly = { finance: true, shopping: false };
const both = { finance: true, shopping: true };
const none = { finance: false, shopping: false };

describe("the guided steps' order", () => {
  it("goes from 'you' to the members step only while an admin still has it", () => {
    expect(afterYouStep(["you", "members"])).toBe("/setup/members");
    expect(afterYouStep(["members"])).toBe("/setup/members");
    expect(afterYouStep(["you"])).toBe("/");
    expect(afterYouStep([])).toBe("/");
  });

  it("follows only its own addresses", () => {
    expect(safeNextStep("/setup/members")).toBe("/setup/members");
    expect(safeNextStep("/setup/shopping")).toBe("/setup/shopping");
    expect(safeNextStep("/")).toBe("/");
    expect(safeNextStep("https://example.com")).toBe("/");
    expect(safeNextStep(null)).toBe("/");
  });
});

describe("Money basics in the guided steps (spec 003)", () => {
  it("003 AC-8.1 after the members step comes Money basics while it's unfinished and released", () => {
    expect(afterMembersStep(["money"])).toBe("/setup/money");
    expect(afterMembersStep([])).toBe("/");
    expect(afterYouStep(["money"])).toBe("/setup/money");
    expect(afterYouStep(["you", "members", "money"])).toBe("/setup/members");
    expect(visibleSteps(["you", "members", "money"], none)).toEqual(["you", "members"]);
    expect(visibleSteps(["you", "money"], moneyOnly)).toEqual(["you", "money"]);
    expect(safeNextStep("/setup/money")).toBe("/setup/money");
    expect(stepCount(moneyOnly)).toBe(4);
    expect(stepCount(none)).toBe(3);
  });
});

describe("Shopping in the guided steps (spec 005, R9)", () => {
  it("005 AC-7.1 after Money basics comes Shopping while it's unfinished and released", () => {
    expect(afterMoneyStep(["shopping"])).toBe("/setup/shopping");
    expect(afterMoneyStep([])).toBe("/");
    expect(afterMembersStep(["shopping"])).toBe("/setup/shopping");
    expect(afterMembersStep(["money", "shopping"])).toBe("/setup/money");
    expect(afterYouStep(["shopping"])).toBe("/setup/shopping");
    expect(stepCount(both)).toBe(5);
    // Shopping needs money released too (shoppingReleased).
    expect(stepCount({ finance: false, shopping: true })).toBe(3);
  });

  it("005 AC-8.4 the Shopping step is offered only while shopping is released", () => {
    const all = ["you", "members", "money", "shopping"] as const;
    expect(visibleSteps([...all], both)).toEqual([...all]);
    expect(visibleSteps([...all], moneyOnly)).toEqual(["you", "members", "money"]);
    expect(visibleSteps([...all], { finance: false, shopping: true })).toEqual(["you", "members"]);
  });
});
