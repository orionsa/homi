import { describe, expect, it } from "vitest";

import { exportRange } from "./export-range";

describe("which months can be exported", () => {
  it("011 AC-1.5 no money, or money only in later months, is nothing to export", () => {
    expect(exportRange(null, "2027-03")).toEqual({ kind: "nothing" });
    expect(exportRange("2027-04", "2027-03")).toEqual({ kind: "nothing" });
    expect(exportRange("2027-03", "2027-03")).toEqual({ kind: "ok" });
  });

  it("up to 120 months are exported; an older first month is named, not cut off", () => {
    expect(exportRange("2017-04", "2027-03")).toEqual({ kind: "ok" });
    expect(exportRange("2017-03", "2027-03")).toEqual({ kind: "too_long", firstMonth: "2017-03" });
    expect(exportRange("0026-03", "2027-03")).toEqual({ kind: "too_long", firstMonth: "0026-03" });
  });
});
