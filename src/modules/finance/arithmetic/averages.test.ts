import { describe, expect, it } from "vitest";

import { monthlyAverage } from "./averages";

describe("monthlyAverage", () => {
  it("rounds to the nearest agora, a half up", () => {
    expect(monthlyAverage(1000, 4)).toBe(250);
    expect(monthlyAverage(1000, 3)).toBe(333);
    expect(monthlyAverage(2000, 3)).toBe(667);
    expect(monthlyAverage(5, 2)).toBe(3);
    expect(monthlyAverage(0, 5)).toBe(0);
  });

  it("is null with no months to average over", () => {
    expect(monthlyAverage(0, 0)).toBeNull();
  });

  it("refuses fractions of an agora", () => {
    expect(() => monthlyAverage(10.5, 2)).toThrow(RangeError);
  });
});
