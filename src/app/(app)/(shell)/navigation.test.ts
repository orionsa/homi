import { describe, expect, it } from "vitest";

import type { Feature } from "@/lib/release";

import {
  addressMatches,
  currentEntryId,
  NAV_ENTRIES,
  onQuickAddScreen,
  QUICK_ADD_ENTRIES,
  visibleEntries,
} from "./navigation";

// Spec 006, T003 (contracts/navigation.md): the lists, their switches and the current item.

const allOn = () => true;
const only =
  (...on: Feature[]) =>
  (feature: Feature) =>
    on.includes(feature);

describe("006 AC-1.2 the navigation's list", () => {
  it("lists today, then house settings, members and profile, in that order", () => {
    expect(NAV_ENTRIES.map((entry) => [entry.id, entry.group, entry.href])).toEqual([
      ["today", "parts", "/"],
      ["houseSettings", "house", "/settings/house"],
      ["members", "house", "/members"],
      ["profile", "house", "/profile"],
    ]);
  });

  it("gives each item its own message key and icon", () => {
    for (const entry of NAV_ENTRIES) {
      expect(entry.labelKey).toBe(entry.id);
      expect(entry.icon).toBe(entry.id);
    }
  });
});

describe("006 AC-1.3 items follow the release switches", () => {
  it("shows everything when every switch allows it", () => {
    expect(visibleEntries(NAV_ENTRIES, allOn).map((entry) => entry.id)).toEqual([
      "today",
      "houseSettings",
      "members",
      "profile",
    ]);
  });

  it("with houses off, hides house settings and members; today and profile are always there", () => {
    expect(visibleEntries(NAV_ENTRIES, only("foundation")).map((entry) => entry.id)).toEqual([
      "today",
      "profile",
    ]);
  });

  it("has no money item and no quick-add kind until money is on the frame (task T007)", () => {
    expect(NAV_ENTRIES.some((entry) => entry.feature === "finance")).toBe(false);
    expect(visibleEntries(QUICK_ADD_ENTRIES, allOn)).toEqual([]);
  });
});

describe("006 AC-1.8 the current item", () => {
  it("marks the item whose address the screen is at or under", () => {
    expect(currentEntryId(NAV_ENTRIES, "/members")).toBe("members");
    expect(currentEntryId(NAV_ENTRIES, "/members/kids/new")).toBe("members");
    expect(currentEntryId(NAV_ENTRIES, "/settings/house")).toBe("houseSettings");
    expect(currentEntryId(NAV_ENTRIES, "/profile")).toBe("profile");
  });

  it("marks today only on / itself", () => {
    expect(currentEntryId(NAV_ENTRIES, "/")).toBe("today");
    expect(currentEntryId(NAV_ENTRIES, "/somewhere")).toBeUndefined();
  });

  it("chooses the longest match", () => {
    const entries = [
      { id: "a", matches: ["/money"] },
      { id: "b", matches: ["/money/bills"] },
    ];
    expect(currentEntryId(entries, "/money/bills/1")).toBe("b");
    expect(currentEntryId(entries, "/money/tags")).toBe("a");
  });

  it("matches whole parts of the address only", () => {
    expect(addressMatches("/members", "/members")).toBe(true);
    expect(addressMatches("/members/x", "/members")).toBe(true);
    expect(addressMatches("/membership", "/members")).toBe(false);
  });
});

describe("006 AC-1.6 where quick add's own screens are", () => {
  it("knows a quick-add screen, so the floating + isn't shown there", () => {
    const kinds = [{ href: "/money/expenses/new" }];
    expect(onQuickAddScreen(kinds, "/money/expenses/new")).toBe(true);
    expect(onQuickAddScreen(kinds, "/money")).toBe(false);
    expect(onQuickAddScreen([], "/")).toBe(false);
  });
});
