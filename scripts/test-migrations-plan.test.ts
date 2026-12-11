import { describe, expect, it } from "vitest";

import { planTestPush, versionOf } from "./test-migrations-plan.ts";

describe("planTestPush", () => {
  it("AC-2.3 pushes when homi-test matches this branch", () => {
    expect(planTestPush(["0011", "0012"], ["0011", "0012"])).toEqual({ action: "push" });
  });

  it("AC-2.3 pushes when this branch adds migrations homi-test doesn't have yet", () => {
    expect(planTestPush(["0011", "0012", "0013"], ["0011", "0012"])).toEqual({ action: "push" });
  });

  it("AC-2.3 skips the push when only another pull request's migrations are ahead", () => {
    expect(planTestPush(["0011", "0012"], ["0011", "0012", "0013"])).toEqual({
      action: "skip",
      fromElsewhere: ["0013"],
    });
  });

  it("AC-2.3 fails when another pull request's and this branch's migrations both differ", () => {
    expect(planTestPush(["0011", "0012", "0014"], ["0011", "0012", "0013"])).toEqual({
      action: "fail",
      fromElsewhere: ["0013"],
      added: ["0014"],
    });
  });
});

describe("versionOf", () => {
  it("reads the version from a migration's file name", () => {
    expect(versionOf("0012_finance.sql")).toBe("0012");
  });
});
