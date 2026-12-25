/**
 * What the app's navigation lists, and what "+" can add (spec 006, AC-1.2,
 * AC-1.3, AC-1.6, AC-2.1; research R6; contracts/navigation.md).
 *
 * One list says what's shown, in what order and under which release switch.
 * The frame (layout.tsx) filters it by the switches; the browser part
 * (ShellClient.tsx) marks the current item from the address. Documents
 * follow both `documents` and `tasks` (spec 010, T008); Tasks, Events and the Task
 * and Event kinds follow the `tasks` switch (spec 007, T006, T012).
 * Money and the expense kind follow the `finance` switch (task T007);
 * Shopping follows both `shopping` and `finance` (spec 005, T008).
 */
import type { NavIcon } from "@/ui";

import type { Feature } from "@/lib/release";

export type NavId =
  | "today"
  | "tasks"
  | "money"
  | "shopping"
  | "events"
  | "documents"
  | "houseSettings"
  | "members"
  | "profile";

export type NavEntry = {
  id: NavId;
  /** Its name's key in the `navigation` messages. */
  labelKey: NavId;
  icon: NavIcon;
  /** Its main screen. */
  href: string;
  /** "parts" of the app first, then the house's items, after a divider. */
  group: "parts" | "house";
  /** How big it is in the new look (spec 012, AC-5.1): the parts of the app are large. */
  size: "large" | "small";
  /** The release switch it needs (or every one of several); none means always shown. */
  feature?: Feature | readonly Feature[];
  /**
   * Addresses that count as inside it, for marking it current: the address
   * itself or anything under it. "/" counts only on "/" itself.
   */
  matches: string[];
};

/** The list, in the order it's shown (contracts/navigation.md, "The list"). */
export const NAV_ENTRIES: readonly NavEntry[] = [
  {
    id: "today",
    labelKey: "today",
    icon: "today",
    href: "/",
    group: "parts",
    size: "large",
    matches: ["/"],
  },
  {
    // Spec 007 (AC-4.5): after Today and before Money; the calendar is inside it.
    id: "tasks",
    labelKey: "tasks",
    icon: "tasks",
    href: "/tasks",
    group: "parts",
    size: "large",
    feature: "tasks",
    matches: ["/tasks"],
  },
  {
    id: "money",
    labelKey: "money",
    icon: "money",
    href: "/money",
    group: "parts",
    size: "large",
    feature: "finance",
    matches: ["/money"],
  },
  {
    id: "shopping",
    labelKey: "shopping",
    icon: "shopping",
    href: "/shopping",
    group: "parts",
    size: "large",
    // Shopping is released only after money (spec 005, Assumptions).
    feature: ["shopping", "finance"],
    matches: ["/shopping"],
  },
  {
    // Spec 007 (AC-6.5): the first of the house's items (ui-ux.md).
    id: "events",
    labelKey: "events",
    icon: "events",
    href: "/events",
    group: "house",
    size: "small",
    feature: "tasks",
    matches: ["/events"],
  },
  {
    // Spec 010 (T008): after Events, while both `documents` and `tasks` are released.
    id: "documents",
    labelKey: "documents",
    icon: "documents",
    href: "/documents",
    group: "house",
    size: "small",
    feature: ["documents", "tasks"],
    matches: ["/documents"],
  },
  {
    id: "houseSettings",
    labelKey: "houseSettings",
    icon: "houseSettings",
    href: "/settings/house",
    group: "house",
    size: "small",
    feature: "houses",
    matches: ["/settings"],
  },
  {
    id: "members",
    labelKey: "members",
    icon: "members",
    href: "/members",
    group: "house",
    size: "small",
    feature: "houses",
    matches: ["/members"],
  },
  {
    id: "profile",
    labelKey: "profile",
    icon: "profile",
    href: "/profile",
    group: "house",
    size: "small",
    matches: ["/profile"],
  },
];

export type QuickAddEntry = {
  id: "expense" | "task" | "event" | "shopping";
  /** Keys in the `navigation` messages: the kind's name and "Add …". */
  labelKey: "expense" | "task" | "event" | "shoppingItem";
  addLabelKey: "addExpense" | "addTask" | "addEvent" | "addShoppingItem";
  href: string;
  /** Shown only when every switch named is on. */
  feature: Feature | readonly Feature[];
};

/** What "+" can add (contracts/navigation.md, "Quick add"). */
export const QUICK_ADD_ENTRIES: readonly QuickAddEntry[] = [
  {
    id: "expense",
    labelKey: "expense",
    addLabelKey: "addExpense",
    href: "/money/expenses/new",
    feature: "finance",
  },
  {
    // Spec 007, AC-1.5: the task form, title focused (ui-ux.md's order: expense, task, event, shopping item).
    id: "task",
    labelKey: "task",
    addLabelKey: "addTask",
    href: "/tasks/new",
    feature: "tasks",
  },
  {
    // Spec 007, AC-6.1: the event form.
    id: "event",
    labelKey: "event",
    addLabelKey: "addEvent",
    href: "/events/new",
    feature: "tasks",
  },
  {
    // Spec 005, AC-1.9: to the Supermarket list, or another picked there.
    id: "shopping",
    labelKey: "shoppingItem",
    addLabelKey: "addShoppingItem",
    href: "/shopping/add",
    feature: ["shopping", "finance"],
  },
];

/**
 * A quick-add kind's address from the screen it's opened on: quick add
 * returns there afterwards (`?back=`, spec 003's quick add), with the
 * screen's own query, such as the month being looked at.
 */
export function quickAddHref(href: string, pathname: string, search = ""): string {
  const here = search ? `${pathname}?${search}` : pathname;
  return `${href}?back=${encodeURIComponent(here)}`;
}

/** Whether each switch the lists use is on (isReleased). */
export type Released = (feature: Feature) => boolean;

/** The entries whose switch allows them, in order. */
export function visibleEntries<T extends { feature?: Feature | readonly Feature[] }>(
  entries: readonly T[],
  released: Released,
): T[] {
  return entries.filter((entry) => {
    if (entry.feature === undefined) return true;
    const needed: readonly Feature[] =
      typeof entry.feature === "string" ? [entry.feature] : entry.feature;
    return needed.every(released);
  });
}

/** Whether `pathname` is `match` itself or under it. "/" matches only itself. */
export function addressMatches(pathname: string, match: string): boolean {
  if (match === "/") return pathname === "/";
  return pathname === match || pathname.startsWith(`${match}/`);
}

/** The current item: the one with the longest match for the address, if any. */
export function currentEntryId<T extends { id: string; matches: string[] }>(
  entries: readonly T[],
  pathname: string,
): T["id"] | undefined {
  let best: { id: T["id"]; length: number } | undefined;
  for (const entry of entries) {
    for (const match of entry.matches) {
      if (addressMatches(pathname, match) && (!best || match.length > best.length)) {
        best = { id: entry.id, length: match.length };
      }
    }
  }
  return best?.id;
}

/** Whether the address is one of the quick-add screens, where "+" isn't shown. */
export function onQuickAddScreen(kinds: readonly { href: string }[], pathname: string): boolean {
  return kinds.some((kind) => addressMatches(pathname, kind.href));
}
