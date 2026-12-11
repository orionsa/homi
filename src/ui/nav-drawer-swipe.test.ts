import { describe, expect, it } from "vitest";

import { swipeCloses, swipeOffset, swipeTransform } from "./nav-drawer-swipe";

// Spec 006, AC-1.4 (research R3): the drawer's swipe arithmetic.

describe("006 AC-1.4 drawer swipe", () => {
  it("in Hebrew the drawer is on the right, so a drag to the right moves it out", () => {
    expect(swipeOffset(120, "rtl", 300)).toBe(120);
    expect(swipeOffset(-50, "rtl", 300)).toBe(0);
  });

  it("in English the drawer is on the left, so a drag to the left moves it out", () => {
    expect(swipeOffset(-120, "ltr", 300)).toBe(120);
    expect(swipeOffset(50, "ltr", 300)).toBe(0);
  });

  it("never moves it further than its width", () => {
    expect(swipeOffset(900, "rtl", 300)).toBe(300);
  });

  it("closes past a third of its width and springs back under it", () => {
    expect(swipeCloses(101, 300)).toBe(true);
    expect(swipeCloses(100, 300)).toBe(false);
    expect(swipeCloses(0, 300)).toBe(false);
    expect(swipeCloses(10, 0)).toBe(false);
  });

  it("moves it the right way on screen", () => {
    expect(swipeTransform(40, "rtl")).toBe("translateX(40px)");
    expect(swipeTransform(40, "ltr")).toBe("translateX(-40px)");
    expect(swipeTransform(0, "ltr")).toBe("");
  });
});
