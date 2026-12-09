import { describe, expect, it } from "vitest";

import { afterMembersStep, afterYouStep, safeNextStep, stepCount, visibleSteps } from "./next-step";

describe("the guided steps' order", () => {
  it("goes from 'you' to the members step only while an admin still has it", () => {
    expect(afterYouStep(["you", "members"])).toBe("/setup/members");
    expect(afterYouStep(["members"])).toBe("/setup/members");
    expect(afterYouStep(["you"])).toBe("/");
    expect(afterYouStep([])).toBe("/");
  });

  it("follows only its own two addresses", () => {
    expect(safeNextStep("/setup/members")).toBe("/setup/members");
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
    expect(visibleSteps(["you", "members", "money"], false)).toEqual(["you", "members"]);
    expect(visibleSteps(["you", "money"], true)).toEqual(["you", "money"]);
    expect(safeNextStep("/setup/money")).toBe("/setup/money");
    expect(stepCount(true)).toBe(4);
    expect(stepCount(false)).toBe(3);
  });
});
