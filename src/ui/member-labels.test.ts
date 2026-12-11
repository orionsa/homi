import { describe, expect, it } from "vitest";

import { firstWord, memberLabels } from "./member-labels";

// Spec 006, AC-4.1 (research R9): the name next to an avatar.

const labelsOf = (...names: string[]) => [
  ...memberLabels(names.map((displayName, i) => ({ id: `m${i}`, displayName }))).values(),
];

describe("006 AC-4.1 memberLabels", () => {
  it("gives each member the first word of their name", () => {
    expect(labelsOf("Admin A", "Adult A", "Kid A")).toEqual(["Admin", "Adult", "Kid"]);
  });

  it("shows full names for members whose first word clashes, and only for them", () => {
    expect(labelsOf("Admin A", "Admin B", "Kid A")).toEqual(["Admin A", "Admin B", "Kid"]);
  });

  it("compares without letter case", () => {
    expect(labelsOf("dana Levi", "Dana Cohen")).toEqual(["dana Levi", "Dana Cohen"]);
  });

  it("keeps both full names when the full names are the same too", () => {
    expect(labelsOf("Noa Levi", "Noa Levi")).toEqual(["Noa Levi", "Noa Levi"]);
  });

  it("uses a one-word name as is, and it can clash with a longer one", () => {
    expect(labelsOf("Avi")).toEqual(["Avi"]);
    expect(labelsOf("Avi", "Avi Cohen")).toEqual(["Avi", "Avi Cohen"]);
  });

  it("ignores extra spaces", () => {
    expect(labelsOf("  Sam   Lee ", "Sam  Park")).toEqual(["Sam Lee", "Sam Park"]);
    expect(firstWord("  Sam   Lee ")).toBe("Sam");
  });

  it("works for Hebrew and English names alike", () => {
    expect(labelsOf("דנה כהן", "דנה לוי", "נועה לוי", "Sam Lee")).toEqual([
      "דנה כהן",
      "דנה לוי",
      "נועה",
      "Sam",
    ]);
  });

  it("is keyed by member id", () => {
    const labels = memberLabels([
      { id: "a", displayName: "Admin A" },
      { id: "b", displayName: "Adult A" },
    ]);
    expect(labels.get("a")).toBe("Admin");
    expect(labels.get("b")).toBe("Adult");
  });
});
