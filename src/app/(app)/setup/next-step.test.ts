import { describe, expect, it } from "vitest";

import { afterYouStep, safeNextStep } from "./next-step";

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
