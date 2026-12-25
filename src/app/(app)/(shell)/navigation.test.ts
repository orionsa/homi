import { describe, expect, it } from "vitest";

import type { Feature } from "@/lib/release";

import {
  addressMatches,
  currentEntryId,
  NAV_ENTRIES,
  onQuickAddScreen,
  QUICK_ADD_ENTRIES,
  quickAddHref,
  visibleEntries,
  type Released,
} from "./navigation";

// Spec 006, T003 (contracts/navigation.md): the lists, their switches and the current item.

const allOn = () => true;
const only =
  (...on: Feature[]) =>
  (feature: Feature) =>
    on.includes(feature);

describe("006 AC-1.2 the navigation's list", () => {
  it("lists today, tasks, money and shopping, then events, documents, house settings, members and profile, in that order", () => {
    expect(NAV_ENTRIES.map((entry) => [entry.id, entry.group, entry.href])).toEqual([
      ["today", "parts", "/"],
      ["tasks", "parts", "/tasks"],
      ["money", "parts", "/money"],
      ["shopping", "parts", "/shopping"],
      ["events", "house", "/events"],
      ["documents", "house", "/documents"],
      ["houseSettings", "house", "/settings/house"],
      ["members", "house", "/members"],
      ["profile", "house", "/profile"],
    ]);
  });

  it("012 AC-5.1 today, tasks, money and shopping are large, the others small", () => {
    const sized = (size: string) =>
      NAV_ENTRIES.filter((entry) => entry.size === size).map((entry) => entry.id);
    expect(sized("large")).toEqual(["today", "tasks", "money", "shopping"]);
    expect(sized("small")).toEqual(["events", "documents", "houseSettings", "members", "profile"]);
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
      "tasks",
      "money",
      "shopping",
      "events",
      "documents",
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

  it("shows money and the expense kind only with finance on (task T007)", () => {
    const withoutMoney = only("foundation", "houses");
    expect(visibleEntries(NAV_ENTRIES, withoutMoney).map((entry) => entry.id)).not.toContain(
      "money",
    );
    expect(visibleEntries(QUICK_ADD_ENTRIES, withoutMoney)).toEqual([]);
    expect(visibleEntries(QUICK_ADD_ENTRIES, only("finance")).map((kind) => kind.id)).toEqual([
      "expense",
    ]);
  });
});

describe("005 AC-1.9 Shopping item in quick add", () => {
  it("005 AC-1.9 lists Shopping item after Expense, only when both shopping and finance are on", () => {
    const ids = (released: Released) =>
      visibleEntries(QUICK_ADD_ENTRIES, released).map((kind) => kind.id);
    expect(ids(only("foundation", "houses", "finance", "shopping"))).toEqual([
      "expense",
      "shopping",
    ]);
    expect(ids(allOn)).toEqual(["expense", "task", "event", "shopping"]);
    expect(ids(only("foundation", "houses", "shopping"))).toEqual([]);
    expect(ids(only("foundation", "houses", "finance"))).toEqual(["expense"]);
    expect(QUICK_ADD_ENTRIES.find((kind) => kind.id === "shopping")?.href).toBe("/shopping/add");
  });
});

describe("005 AC-1.1 Shopping in the menu", () => {
  it("005 AC-1.1 shows Shopping after Money, only when both shopping and finance are on", () => {
    const ids = (released: (feature: Feature) => boolean) =>
      visibleEntries(NAV_ENTRIES, released).map((entry) => entry.id);
    expect(ids(only("foundation", "houses", "finance", "shopping"))).toEqual([
      "today",
      "money",
      "shopping",
      "houseSettings",
      "members",
      "profile",
    ]);
    expect(ids(only("foundation", "houses", "finance"))).not.toContain("shopping");
    // Shopping is released only after money; without money it stays hidden.
    expect(ids(only("foundation", "houses", "shopping"))).not.toContain("shopping");
  });

  it("marks Shopping current on its screens", () => {
    expect(currentEntryId(NAV_ENTRIES, "/shopping")).toBe("shopping");
    expect(currentEntryId(NAV_ENTRIES, "/shopping/lists/abc")).toBe("shopping");
  });
});

describe("006 AC-1.8 the current item", () => {
  it("marks the item whose address the screen is at or under", () => {
    expect(currentEntryId(NAV_ENTRIES, "/members")).toBe("members");
    expect(currentEntryId(NAV_ENTRIES, "/members/kids/new")).toBe("members");
    expect(currentEntryId(NAV_ENTRIES, "/settings/house")).toBe("houseSettings");
    expect(currentEntryId(NAV_ENTRIES, "/profile")).toBe("profile");
    expect(currentEntryId(NAV_ENTRIES, "/money")).toBe("money");
    // Money's own settings are Money, not House settings.
    expect(currentEntryId(NAV_ENTRIES, "/money/settings/categories")).toBe("money");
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

  it("comes back to the screen it was opened from", () => {
    expect(quickAddHref("/money/expenses/new", "/members/1")).toBe(
      "/money/expenses/new?back=%2Fmembers%2F1",
    );
    // With the month being looked at.
    expect(quickAddHref("/money/expenses/new", "/money", "month=2026-09")).toBe(
      "/money/expenses/new?back=%2Fmoney%3Fmonth%3D2026-09",
    );
  });
});

describe("007 tasks in the menu and in quick add", () => {
  const navIds = (released: Released) =>
    visibleEntries(NAV_ENTRIES, released).map((entry) => entry.id);
  const kindIds = (released: Released) =>
    visibleEntries(QUICK_ADD_ENTRIES, released).map((kind) => kind.id);

  it("007 AC-4.5 Tasks comes after Today and before Money in the menu", () => {
    expect(navIds(allOn).slice(0, 3)).toEqual(["today", "tasks", "money"]);
    expect(currentEntryId(NAV_ENTRIES, "/tasks")).toBe("tasks");
    expect(currentEntryId(NAV_ENTRIES, "/tasks/abc/edit")).toBe("tasks");
  });

  it("007 AC-10.4 with tasks off there's no Tasks entry and no Task in '+'", () => {
    const tasksOff = only("foundation", "houses", "finance", "shopping");
    expect(navIds(tasksOff)).not.toContain("tasks");
    expect(kindIds(tasksOff)).not.toContain("task");
    expect(kindIds(only("tasks"))).toEqual(["task", "event"]);
    expect(QUICK_ADD_ENTRIES.find((kind) => kind.id === "task")?.href).toBe("/tasks/new");
    expect(navIds(tasksOff)).not.toContain("events");
    expect(kindIds(tasksOff)).not.toContain("event");
  });

  it("007 AC-6.5 Events is the first of the house's items, and 'Event' comes after 'Task' in '+'", () => {
    expect(navIds(allOn).slice(navIds(allOn).indexOf("shopping") + 1)).toEqual([
      "events",
      "documents",
      "houseSettings",
      "members",
      "profile",
    ]);
    expect(NAV_ENTRIES.find((entry) => entry.id === "events")?.group).toBe("house");
    expect(currentEntryId(NAV_ENTRIES, "/events/abc")).toBe("events");
    expect(QUICK_ADD_ENTRIES.find((kind) => kind.id === "event")?.href).toBe("/events/new");
  });
});

describe("spec 010 Documents in the navigation", () => {
  const navIds = (released: Released) => visibleEntries(NAV_ENTRIES, released).map((e) => e.id);

  it("010 AC-8.6 Documents comes after Events, only while both documents and tasks are on", () => {
    const all = navIds(allOn);
    expect(all.indexOf("documents")).toBe(all.indexOf("events") + 1);
    expect(navIds(only("foundation", "houses", "tasks"))).not.toContain("documents");
    expect(navIds(only("foundation", "houses", "documents"))).not.toContain("documents");
    expect(navIds(only("foundation", "houses", "tasks", "documents"))).toContain("documents");
    expect(currentEntryId(NAV_ENTRIES, "/documents/abc/edit")).toBe("documents");
  });

  it("isn't something '+' can add (spec 010, Out of Scope)", () => {
    expect(QUICK_ADD_ENTRIES.map((kind) => kind.href)).not.toContain("/documents/new");
  });
});
