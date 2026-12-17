import { describe, expect, it } from "vitest";

import {
  afterMembersStep,
  afterMoneyStep,
  afterShoppingStep,
  afterYouStep,
  safeNextStep,
  stepCount,
  visibleSteps,
} from "./next-step";

const moneyOnly = { finance: true, shopping: false, notifications: false };
const both = { finance: true, shopping: true, notifications: false };
const none = { finance: false, shopping: false, notifications: false };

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
    expect(stepCount({ finance: false, shopping: true, notifications: false })).toBe(3);
  });

  it("005 AC-8.4 the Shopping step is offered only while shopping is released", () => {
    const all = ["you", "members", "money", "shopping"] as const;
    expect(visibleSteps([...all], both)).toEqual([...all]);
    expect(visibleSteps([...all], moneyOnly)).toEqual(["you", "members", "money"]);
    expect(
      visibleSteps([...all], { finance: false, shopping: true, notifications: false }),
    ).toEqual(["you", "members"]);
  });
});

describe("Install and notifications in the guided steps (spec 008, R12)", () => {
  const all = { finance: true, shopping: true, notifications: true };

  it("008 AC-1.1 the guided steps end with install and notifications, for admins and joiners", () => {
    // An admin: after Shopping, the last step; a member who joined: right after "you".
    expect(afterShoppingStep(["notifications"])).toBe("/setup/notifications");
    expect(afterMoneyStep(["shopping", "notifications"])).toBe("/setup/shopping");
    expect(afterMoneyStep(["notifications"])).toBe("/setup/notifications");
    expect(afterYouStep(["notifications"])).toBe("/setup/notifications");
    expect(afterShoppingStep([])).toBe("/");
    expect(safeNextStep("/setup/notifications")).toBe("/setup/notifications");
    expect(stepCount(all)).toBe(6);
  });

  it("008 AC-7.4 the step is offered only while notifications are released", () => {
    const steps = ["you", "members", "money", "shopping", "notifications"] as const;
    expect(visibleSteps([...steps], all)).toEqual([...steps]);
    expect(visibleSteps([...steps], { ...all, notifications: false })).toEqual([
      "you",
      "members",
      "money",
      "shopping",
    ]);
    expect(stepCount({ ...all, notifications: false })).toBe(5);
  });
});
