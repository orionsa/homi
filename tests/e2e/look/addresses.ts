import { readdirSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import {
  addBillTo,
  addBudgetTo,
  addDefaultCategories,
  addDocumentTo,
  addEventTo,
  addExpenseTo,
  addFinishedTrip,
  addKidTo,
  addShoppingTo,
  addTagTo,
  addTaskTo,
  expect,
  houseOfTwo,
  moneyRecordsOf,
  seedMoneyIn,
  softDeleteIn,
  turnOnAssistantFor,
  type E2eNewcomer,
} from "../fixtures";
import { dayIn, todayAt } from "../house-clock";
import { addMonths, thisMonth } from "../money-dates";
import { addNotificationTo } from "../notifications-browser";

// Spec 012, T014: every page of the app and an address to open it at. The list
// of pages comes from the files, so a new page without an address here fails
// every-screen.spec.ts.

const APP = join(import.meta.dirname, "../../../src/app");

/**
 * Every page in src/app as its route: "/documents/[id]/edit". Folders in
 * brackets, such as "(shell)", aren't part of an address.
 */
export function routesInTheApp(): string[] {
  return readdirSync(APP, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file === "page.tsx" || file.endsWith("/page.tsx"))
    .map(
      (file) =>
        "/" +
        file
          .split("/")
          .slice(0, -1)
          .filter((folder) => !folder.startsWith("("))
          .join("/"),
    )
    .sort();
}

/** Pages for developers: they don't exist in production, and the gallery has tests of its own. */
export const DEVELOPER_ROUTES = ["/dev/error", "/dev/session-expiry", "/dev/ui"];

/** Pages for people who are signed out. The homepage is drawn at "/". */
export const VISITOR_ADDRESSES: Record<string, string> = {
  "/welcome": "/",
  "/sign-in": "/sign-in",
  "/privacy": "/privacy",
  "/terms": "/terms",
};

/** Pages for someone signed in without a house. A real invite is in visitors.spec.ts. */
export const NO_HOUSE_ADDRESSES: Record<string, string> = {
  "/no-house": "/no-house",
  "/new-house": "/new-house",
  "/join": "/join",
  "/join/[token]": `/join/${"x".repeat(43)}`,
};

/**
 * A house with something of everything, so no screen is empty, and an address
 * for each page a member can open (some have two: a kid's and an adult's).
 * `newcomer` is its admin and `outsider` its adult.
 */
export async function houseWithScreens(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  language: "he" | "en",
) {
  const house = await houseOfTwo("Look screens house", newcomer, outsider, language);
  const { houseId, adminId, adultId } = house;
  await addDefaultCategories(houseId);
  await turnOnAssistantFor(houseId);
  await seedMoneyIn(house);
  const records = await moneyRecordsOf(houseId);
  const month = addMonths(thisMonth(), 1);
  const kid = await addKidTo(houseId, "Noa");
  const expense = await addExpenseTo(houseId, {
    amount: 12000,
    category: "food_out",
    paidOn: `${thisMonth()}-01`,
    paidBy: adminId,
  });
  await addBudgetTo(houseId, "food_out", 15000, thisMonth());
  const tag = await addTagTo(houseId, "Holiday", [expense]);
  const bill = await addBillTo(houseId, {
    name: "Water",
    amount: 9000,
    category: "bills",
    payerId: adminId,
    frequency: "monthly",
    firstDueOn: `${month}-10`,
    isFixed: false,
  });
  const task = await addTaskTo(houseId, {
    title: "Fix the tap",
    status: "accepted",
    assigneeId: adminId,
    dueOn: dayIn(0),
  });
  await addTaskTo(houseId, { title: "Dentist", startsAt: todayAt("23:50"), forWhom: [kid] });
  await addTaskTo(houseId, {
    title: "Buy a present",
    status: "waiting",
    assigneeId: adminId,
    assignedBy: adultId,
  });
  const event = await addEventTo(houseId, { title: "Dinner", startOn: `${month}-12` });
  const document = await addDocumentTo(houseId, {
    name: "Car insurance",
    type: "insurance",
    expiresOn: dayIn(12),
  });
  await addNotificationTo(houseId, adminId, {
    type: "task_asked",
    params: { title: "Fix the tap" },
    link: `/tasks/${task}`,
    actorMemberId: adultId,
    subject: { type: "task", id: task },
  });
  await softDeleteIn("tasks.tasks", await addTaskTo(houseId, { title: "Old task" }), adminId);
  await softDeleteIn(
    "tasks.events",
    await addEventTo(houseId, { title: "Old event", startOn: `${month}-02` }),
    adminId,
  );
  await softDeleteIn(
    "documents.documents",
    await addDocumentTo(houseId, { name: "Old lease", type: "warranty", expiresOn: dayIn(40) }),
    adminId,
  );
  const { listId } = await addShoppingTo(houseId, {
    items: [{ name: "Bread", group: "bakery" }],
    otherLists: ["Pharmacy"],
  });
  const { tripId } = await addFinishedTrip(houseId, listId, {
    finishedBy: adminId,
    storeName: "Corner shop",
    must: 4500,
    notMust: 1200,
    finishedAt: new Date(),
    items: [{ name: "Eggs", group: "dairy", bought: true }],
  });
  await addShoppingTo(houseId, {
    items: [
      { name: "Milk", group: "dairy", checkedBy: adminId },
      { name: "Apples", group: "produce" },
    ],
    goingBy: adminId,
  });

  const addresses: Record<string, string | string[]> = {
    "/": "/",
    "/documents": "/documents",
    "/documents/[id]": `/documents/${document}`,
    "/documents/[id]/edit": `/documents/${document}/edit`,
    "/documents/deleted": "/documents/deleted",
    "/documents/new": "/documents/new",
    "/events": "/events",
    "/events/[id]": `/events/${event}`,
    "/events/[id]/edit": `/events/${event}/edit`,
    "/events/deleted": "/events/deleted",
    "/events/new": "/events/new",
    "/members": "/members",
    "/members/[id]": [`/members/${kid}`, `/members/${adultId}`],
    "/members/kids/new": "/members/kids/new",
    "/money": "/money",
    "/money/bills": "/money/bills",
    "/money/bills/[id]": `/money/bills/${bill}`,
    "/money/bills/[id]/[month]": `/money/bills/${bill}/${month}`,
    "/money/bills/new": "/money/bills/new",
    "/money/categories/[id]": `/money/categories/${records.category}`,
    "/money/expenses/[id]": `/money/expenses/${expense}`,
    "/money/expenses/[id]/refund": `/money/expenses/${expense}/refund`,
    "/money/expenses/new": "/money/expenses/new",
    "/money/export": "/money/export",
    "/money/import": "/money/import",
    // Opens only after a spreadsheet is chosen: every-screen.spec.ts walks it on its own.
    "/money/import/new": [],
    "/money/income": "/money/income",
    "/money/income/entries/[id]": `/money/income/entries/${records.entry}`,
    "/money/income/new": "/money/income/new",
    "/money/income/recurring/[id]": `/money/income/recurring/${records.recurring}`,
    "/money/refunds/[id]": `/money/refunds/${records.refund}`,
    "/money/settings": "/money/settings",
    "/money/settings/budgets": "/money/settings/budgets",
    "/money/settings/categories": "/money/settings/categories",
    "/money/settings/categories/[id]": `/money/settings/categories/${records.category}`,
    "/money/settings/deleted": "/money/settings/deleted",
    "/money/settings/stores": "/money/settings/stores",
    "/money/tags": "/money/tags",
    "/money/tags/[id]": `/money/tags/${tag}`,
    "/money/year": "/money/year",
    "/notifications": "/notifications",
    "/profile": "/profile",
    "/profile/notifications": "/profile/notifications",
    "/profile/google-calendar": "/profile/google-calendar",
    "/profile/telegram": "/profile/telegram",
    "/settings/house": "/settings/house",
    "/settings/house/assistant": "/settings/house/assistant",
    "/settings/house/notifications": "/settings/house/notifications",
    "/setup/members": "/setup/members",
    "/setup/money": "/setup/money",
    "/setup/notifications": "/setup/notifications",
    "/setup/shopping": "/setup/shopping",
    "/setup/you": "/setup/you",
    "/shopping": "/shopping",
    "/shopping/add": "/shopping/add",
    "/shopping/history": "/shopping/history",
    "/shopping/lists/[id]": `/shopping/lists/${listId}`,
    "/shopping/lists/[id]/finish": `/shopping/lists/${listId}/finish`,
    "/shopping/lists/[id]/settings": `/shopping/lists/${listId}/settings`,
    "/shopping/lists/[id]/shop": `/shopping/lists/${listId}/shop`,
    "/shopping/lists/new": "/shopping/lists/new",
    "/shopping/quick/new": "/shopping/quick/new",
    "/shopping/settings": "/shopping/settings",
    "/shopping/trips/[id]": `/shopping/trips/${tripId}`,
    "/tasks": "/tasks",
    "/tasks/[id]": `/tasks/${task}`,
    "/tasks/[id]/edit": `/tasks/${task}/edit`,
    "/tasks/calendar": "/tasks/calendar",
    "/tasks/deleted": "/tasks/deleted",
    "/tasks/new": "/tasks/new",
  };
  return { ...house, kid, bill, addresses };
}

/** Opens an address and makes sure it's that screen, not an error or another one. */
export async function open(page: Page, address: string) {
  const response = await page.goto(address);
  expect(response?.status(), address).toBe(200);
  expect(new URL(page.url()).pathname, address).toBe(address);
  await expect(page.locator("main :is(button, a, input):visible").first(), address).toBeVisible();
  // Homi's mark being drawn: the screen itself isn't there yet.
  await expect(page.locator('[role="status"] .size-14'), address).toHaveCount(0);
}
