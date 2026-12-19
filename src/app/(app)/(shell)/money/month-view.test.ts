import { describe, expect, it } from "vitest";

import { monthViewHref, type MonthView } from "./month-view";

const view: MonthView = { month: "2026-12", category: "cat-1", compare: "year" };

describe("the money month's address", () => {
  it("2026-12-19 moving to another month keeps the category filter and the comparison", () => {
    expect(monthViewHref(view, { month: "2026-11" })).toBe(
      "/money?month=2026-11&category=cat-1&compare=year",
    );
  });

  it("2026-12-19 All clears only the filter, and the part to scroll to comes last", () => {
    expect(monthViewHref(view, { category: null }, "month-expenses")).toBe(
      "/money?month=2026-12&compare=year#month-expenses",
    );
  });

  it("2026-12-19 comparing with last month is the address's default and isn't written", () => {
    expect(monthViewHref({ month: "2026-12", category: null, compare: "month" })).toBe(
      "/money?month=2026-12",
    );
  });
});
