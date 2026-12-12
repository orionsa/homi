import { describe, expect, it, vi } from "vitest";

import type { HouseMember } from "@/modules/identity";

import { memberLabeler } from "./member-label";

// @/ui as a whole loads fonts, which a unit test can't; the helper alone is enough.
vi.mock("@/ui", async () => await import("@/ui/member-labels"));

const member = (id: string, displayName: string): HouseMember => ({
  id,
  displayName,
  photoPath: null,
  color: 1,
  role: "adult",
  birthDate: null,
  hasLogin: true,
});

describe("006 AC-4.1 money rows show the payer's first name", () => {
  it("gives the first name, or the full name when two share it", () => {
    const label = memberLabeler([
      member("a", "Dana Levi"),
      member("b", "Dana Cohen"),
      member("c", "Sam Adult"),
    ]);
    expect(label({ id: "a", name: "Dana Levi" })).toBe("Dana Levi");
    expect(label({ id: "c", name: "Sam Adult" })).toBe("Sam");
    // Found by name when the list has no id (income's owners).
    expect(label({ name: "Sam Adult" })).toBe("Sam");
  });

  it("shows a former member by their full name", () => {
    const label = memberLabeler([member("c", "Sam Adult")]);
    expect(label({ id: "gone", name: "Noa Former" })).toBe("Noa Former");
    // Even when a current member has the same name.
    expect(label({ id: "gone", name: "Sam Adult" })).toBe("Sam Adult");
  });
});
