import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addBudgetTo,
  addDefaultCategories,
  addDocumentTo,
  addExpenseTo,
  addEventTo,
  addShoppingTo,
  addTaskTo,
  expect,
  houseOfTwo,
  linkRenewalTask,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "../fixtures";
import { hydrated, isHebrew, isWide, signInTo } from "../helpers";
import { addMonths, thisMonth } from "../money-dates";

// Spec 008, T019 (AC-8.1 – AC-8.8): Today's sections on phones and
// computers, in Hebrew and English. Each test makes its own house of two (the
// newcomer is its admin, the outsider an adult, Asia/Jerusalem) and opens
// Today as the adult. That the switches hide the sections is in
// tests/e2e/production/today.spec.ts (AC-8.9).

const TEXT = {
  he: {
    budget: "תקציב",
    budgetTotal: "החודש: ₪1,056.90 מתוך ₪1,680.00 בתקציב (62%)",
    budgetOver: "אוכל בחוץ: ₪94.50 מתוך ₪80.00, חריגה מהתקציב",
    budgetWarning: "סופר ופארם: ₪512.40 מתוך ₪600.00 (85%), קרוב לתקציב",
    waiting: "מחכות לתשובה שלי",
    today: "היום",
    openPool: "עוד לא נלקחו",
    comingUp: "בקרוב",
    shopping: "רשימות קניות",
    nothing: "אין היום שום דבר שמחכה לך.",
    accept: "אישור",
    take: "אני לוקח/ת",
    overdue: "באיחור",
    twoItems: "2 פריטים",
    bills: /תשלומים שמחכים לך/,
    setup: "להשלים את ההגדרה",
  },
  en: {
    budget: "Budget",
    budgetTotal: "This month: ₪1,056.90 of ₪1,680.00 budgeted (62%)",
    budgetOver: "Food out: ₪94.50 of ₪80.00, over budget",
    budgetWarning: "Supermarket and pharmacy: ₪512.40 of ₪600.00 (85%), close to budget",
    waiting: "Waiting for my answer",
    today: "Today",
    openPool: "Nobody has taken yet",
    comingUp: "Coming up",
    shopping: "Shopping lists",
    nothing: "Nothing needs you today.",
    accept: "Accept",
    take: "I'll take it",
    overdue: "Overdue",
    twoItems: "2 items",
    bills: /Bills waiting/,
    setup: "Finish setting up",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** A day on Israel's clocks, `days` from today: "YYYY-MM-DD". */
function dayIn(days: number): string {
  const at = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(at);
}

/** An instant today on Israel's clocks at `time` ("HH:MM"), as UTC ISO text. */
function todayAt(time: string): string {
  const day = dayIn(0);
  // Israel is UTC+2 or +3: try both and keep the one that reads back right.
  for (const offset of ["+02:00", "+03:00"]) {
    const at = new Date(`${day}T${time}:00${offset}`);
    const back = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jerusalem",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at);
    if (back === time) return at.toISOString();
  }
  throw new Error(`No ${time} today in Israel`);
}

async function openToday(page: Page, who: E2eNewcomer): Promise<void> {
  await signInTo(page, who, "/");
  await hydrated(page);
}

const section = (page: Page, id: string) => page.getByTestId(`today-${id}`);

async function house(
  name: string,
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  return houseOfTwo(name, newcomer, outsider, languageOf(testInfo));
}

test("008 AC-8.1 waiting for my answer comes first with accept and decline", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Waiting house", newcomer, outsider, testInfo);
  await addTaskTo(home.houseId, {
    title: "Call the plumber",
    dueOn: dayIn(0),
    status: "waiting",
    assigneeId: home.adultId,
    assignedBy: home.adminId,
  });
  await openToday(page, outsider);
  const waiting = section(page, "waiting");
  await expect(waiting.getByRole("heading", { name: text.waiting })).toBeVisible();
  // First of Today's sections.
  await expect(page.locator('[data-testid^="today-"]').first()).toHaveAttribute(
    "data-testid",
    "today-waiting",
  );
  await expect(waiting).toContainText("Call the plumber");
  await waiting.getByRole("button", { name: text.accept }).click();
  await expect(section(page, "waiting")).toHaveCount(0);
});

test("008 AC-8.2 today's items in time order", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Today items house", newcomer, outsider, testInfo);
  await addTaskTo(home.houseId, {
    title: "Dentist at five",
    startsAt: todayAt("17:00"),
    endsAt: todayAt("17:30"),
  });
  await addTaskTo(home.houseId, {
    title: "Garage at eight",
    startsAt: todayAt("08:00"),
    endsAt: todayAt("09:00"),
  });
  await addEventTo(home.houseId, { title: "School trip", startOn: dayIn(0) });
  await addTaskTo(home.houseId, { title: "Water the plants", dueOn: dayIn(0) });
  await addTaskTo(home.houseId, {
    title: "Return the books",
    dueOn: dayIn(-3),
    status: "accepted",
    assigneeId: home.adultId,
  });
  await openToday(page, outsider);
  const today = section(page, "items");
  await expect(today.getByRole("heading", { name: text.today, exact: true })).toBeVisible();
  const rows = today.getByRole("listitem");
  await expect(rows).toHaveCount(5);
  const order = [
    "Garage at eight",
    "Dentist at five",
    "School trip",
    "Water the plants",
    "Return the books",
  ];
  for (const [index, title] of order.entries()) {
    await expect(rows.nth(index)).toContainText(title);
  }
  await expect(rows.nth(4)).toContainText(text.overdue);
  // Each opens its task or event.
  await rows.nth(2).getByRole("link").click();
  await page.waitForURL(/\/events\//);
});

test("008 AC-8.3 events coming up", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Coming up house", newcomer, outsider, testInfo);
  await addEventTo(home.houseId, {
    title: "Grandparents visit",
    startOn: dayIn(2),
    endOn: dayIn(4),
  });
  await addEventTo(home.houseId, { title: "Far away fair", startOn: dayIn(6) });
  await openToday(page, outsider);
  const coming = section(page, "coming-up");
  await expect(coming.getByRole("heading", { name: text.comingUp })).toBeVisible();
  await expect(coming).toContainText("Grandparents visit");
  await expect(coming).not.toContainText("Far away fair");
});

test("008 AC-8.4 open-pool tasks due soon with I'll take it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Open pool house", newcomer, outsider, testInfo);
  await addTaskTo(home.houseId, { title: "Fix the gate", dueOn: dayIn(1) });
  await addTaskTo(home.houseId, { title: "Paint the fence", dueOn: dayIn(9) });
  await openToday(page, outsider);
  const pool = section(page, "open-pool");
  await expect(pool.getByRole("heading", { name: text.openPool })).toBeVisible();
  await expect(pool).toContainText("Fix the gate");
  await expect(pool).not.toContainText("Paint the fence");
  await pool.getByRole("button", { name: text.take }).click();
  await expect(section(page, "open-pool")).toHaveCount(0);
});

test("008 AC-8.5 shopping lists with their counts", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Shopping today house", newcomer, outsider, testInfo);
  await addDefaultCategories(home.houseId);
  const { listId } = await addShoppingTo(home.houseId, {
    items: [
      { name: "Milk", group: "dairy" },
      { name: "Eggs", group: "dairy" },
    ],
  });
  await openToday(page, outsider);
  const shopping = section(page, "shopping");
  await expect(shopping.getByRole("heading", { name: text.shopping })).toBeVisible();
  await expect(shopping).toContainText(text.twoItems);
  await shopping.getByText(text.twoItems).click();
  await page.waitForURL(new RegExp(`/shopping/lists/${listId}`));
});

test("008 AC-8.6 bills and the setup checklist stay", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Bills today house", newcomer, outsider, testInfo);
  await addDefaultCategories(home.houseId);
  await addBillTo(home.houseId, {
    name: "Electricity",
    amount: 45000,
    category: "housing",
    payerId: home.adultId,
    frequency: "monthly",
    firstDueOn: dayIn(0),
    isFixed: true,
  });
  await openToday(page, outsider);
  await expect(page.getByRole("region", { name: text.bills })).toContainText("Electricity");
  await expect(page.getByText(text.setup)).toBeVisible();
  await expect(page.getByTestId("today-nothing")).toHaveCount(0);
});

test("008 AC-8.7 an empty house says nothing needs you today", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await house("Empty today house", newcomer, outsider, testInfo);
  await openToday(page, outsider);
  await expect(page.getByTestId("today-nothing")).toHaveText(text.nothing);
  await expect(page.locator('section[data-testid^="today-"]')).toHaveCount(0);
});

test("008 AC-8.8 one column on phones and two from 1024 px", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const home = await house("Columns today house", newcomer, outsider, testInfo);
  await addTaskTo(home.houseId, {
    title: "Call the plumber",
    status: "waiting",
    assigneeId: home.adultId,
    assignedBy: home.adminId,
  });
  await addTaskTo(home.houseId, { title: "Water the plants", dueOn: dayIn(0) });
  await addTaskTo(home.houseId, { title: "Fix the gate", dueOn: dayIn(1) });
  await addEventTo(home.houseId, { title: "Grandparents visit", startOn: dayIn(2) });
  await openToday(page, outsider);
  const ids = ["waiting", "items", "open-pool", "coming-up"];
  const boxes = [];
  for (const id of ids) {
    const box = await section(page, id).boundingBox();
    expect(box, id).not.toBeNull();
    boxes.push(box!);
  }
  const [waiting, items, pool, coming] = boxes;
  // The order on the page: waiting, today, open pool in the first column.
  expect(waiting!.y).toBeLessThan(items!.y);
  expect(items!.y).toBeLessThan(pool!.y);
  if (isWide(page)) {
    // Coming up beside them, in the other column.
    await expect(page.getByTestId("columns-aside").getByTestId("today-coming-up")).toBeVisible();
    expect(Math.abs(coming!.x - waiting!.x)).toBeGreaterThan(100);
    expect(coming!.y).toBeLessThan(pool!.y + pool!.height);
  } else {
    // One column: coming up below, at the same start.
    expect(coming!.y).toBeGreaterThan(pool!.y);
    expect(Math.abs(coming!.x - waiting!.x)).toBeLessThan(2);
  }
});

// Spec 009, T013 (User Story 7): this month against budget, after the bills.

/**
 * A house whose month has Food out ₪94.50 of ₪80 (over), Supermarket
 * ₪512.40 of ₪600 (85%) and Housing ₪450 expected of ₪1,000 (45%, not
 * listed), with the Housing bill waiting today.
 */
async function budgetHouse(newcomer: E2eNewcomer, outsider: E2eNewcomer, testInfo: TestInfo) {
  const home = await house("Budget today house", newcomer, outsider, testInfo);
  await addDefaultCategories(home.houseId);
  await addExpenseTo(home.houseId, {
    paidBy: home.adultId,
    category: "food_out",
    amount: 9450,
    paidOn: dayIn(0),
    description: "Falafel",
  });
  await addExpenseTo(home.houseId, {
    paidBy: home.adminId,
    category: "supermarket",
    amount: 51240,
    paidOn: dayIn(0),
    description: "Weekly shop",
  });
  await addBillTo(home.houseId, {
    name: "Electricity",
    amount: 45000,
    category: "housing",
    payerId: home.adultId,
    frequency: "monthly",
    firstDueOn: dayIn(0),
    isFixed: true,
  });
  await addBudgetTo(home.houseId, "food_out", 8000, thisMonth());
  await addBudgetTo(home.houseId, "supermarket", 60000, thisMonth());
  await addBudgetTo(home.houseId, "housing", 100000, thisMonth());
  return home;
}

test("009 AC-7.1 Today shows the month against budget and the categories at 80% or more", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await budgetHouse(newcomer, outsider, testInfo);
  await openToday(page, outsider);
  const budget = section(page, "budget");
  await expect(budget.getByRole("heading", { name: text.budget })).toBeVisible();
  const lines = budget.getByRole("listitem");
  await expect(lines).toHaveText([text.budgetTotal, text.budgetOver, text.budgetWarning]);
  await lines.nth(1).getByRole("link").click();
  await page.waitForURL((url) => url.pathname === "/money");
});

test("009 AC-7.2 without budgets the section is hidden", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  // Spending and a bill, and a budget that was removed from this month on.
  const home = await house("No budget today house", newcomer, outsider, testInfo);
  await addDefaultCategories(home.houseId);
  await addExpenseTo(home.houseId, {
    paidBy: home.adultId,
    category: "food_out",
    amount: 9450,
    paidOn: dayIn(0),
  });
  await addBillTo(home.houseId, {
    name: "Electricity",
    amount: 45000,
    category: "housing",
    payerId: home.adultId,
    frequency: "monthly",
    firstDueOn: dayIn(0),
    isFixed: true,
  });
  await addBudgetTo(home.houseId, "food_out", 8000, addMonths(thisMonth(), -1));
  await addBudgetTo(home.houseId, "food_out", null, thisMonth());
  await openToday(page, outsider);
  await expect(page.getByRole("region", { name: text.bills })).toContainText("Electricity");
  await expect(section(page, "budget")).toHaveCount(0);
});

test("009 AC-7.3 the section comes right after the bills", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await budgetHouse(newcomer, outsider, testInfo);
  await openToday(page, outsider);
  const bills = await page.getByRole("region", { name: text.bills }).boundingBox();
  const budget = await section(page, "budget").boundingBox();
  const setup = await page.getByText(text.setup).boundingBox();
  expect(bills).not.toBeNull();
  expect(budget).not.toBeNull();
  // Right after the bills, before the setup checklist.
  expect(budget!.y).toBeGreaterThanOrEqual(bills!.y + bills!.height - 1);
  if (setup) expect(setup.y).toBeGreaterThan(budget!.y);
  if (isWide(page)) {
    await expect(page.getByTestId("columns-aside").getByTestId("today-budget")).toBeVisible();
  }
});

// Spec 010, T021 (User Story 7): Today's Renewals.

const RENEWALS = {
  he: { title: "חידושים", open: "במשימות הפתוחות", hasIt: "אצל" },
  en: { title: "Renewals", open: "Open pool", hasIt: "has it" },
};

/** A document expiring in `days` days, with its renewal task as the app makes it (open, or someone's). */
async function renewalOf(
  home: E2eHouse,
  name: string,
  days: number,
  assigneeId?: string,
): Promise<string> {
  const expiresOn = dayIn(days);
  const documentId = await addDocumentTo(home.houseId, { name, type: "insurance", expiresOn });
  const taskId = await addTaskTo(home.houseId, {
    title: name,
    dueOn: expiresOn,
    status: assigneeId ? "accepted" : "open",
    assigneeId,
    renewal: { documentId, kind: "renew" },
  });
  await linkRenewalTask(documentId, taskId);
  return documentId;
}

test("010 AC-7.1 Today lists renewals with who has each, opening the document", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = RENEWALS[languageOf(testInfo)];
  const home = await house("Renewals today house", newcomer, outsider, testInfo);
  await renewalOf(home, "Car insurance", 12, home.adminId);
  const expired = await renewalOf(home, "Home insurance", -3);
  await addDocumentTo(home.houseId, { name: "Passport", type: "passport", expiresOn: dayIn(300) });
  await openToday(page, outsider);

  const renewals = section(page, "renewals");
  await expect(renewals.getByRole("heading", { name: text.title })).toBeVisible();
  const rows = renewals.getByRole("listitem");
  // Expired first, then soonest; nothing outside its window.
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Home insurance");
  await expect(rows.nth(0)).toContainText(text.open);
  await expect(rows.nth(1)).toContainText("Car insurance");
  await expect(rows.nth(1)).toContainText(home.adminName.split(" ")[0]!);
  await expect(rows.nth(1)).toContainText(text.hasIt);
  await expect(renewals).not.toContainText("Passport");

  await rows.nth(0).getByRole("link").click();
  await page.waitForURL(`**/documents/${expired}`);
});

test("010 AC-7.2 the section is hidden with no renewals", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const home = await house("No renewals today house", newcomer, outsider, testInfo);
  await addDocumentTo(home.houseId, { name: "Passport", type: "passport", expiresOn: dayIn(300) });
  await openToday(page, outsider);
  await expect(page.getByTestId("today-nothing")).toBeVisible();
  await expect(section(page, "renewals")).toHaveCount(0);
});

test("010 AC-7.3 Renewals comes right after Coming up, in the second column on a computer", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Renewals order house", newcomer, outsider, testInfo);
  await addEventTo(home.houseId, { title: "Grandparents visit", startOn: dayIn(2) });
  await renewalOf(home, "Car insurance", 20);
  await openToday(page, outsider);
  const coming = await section(page, "coming-up").boundingBox();
  const renewals = await section(page, "renewals").boundingBox();
  expect(coming).not.toBeNull();
  expect(renewals).not.toBeNull();
  // Right after Coming up, in the same column.
  expect(renewals!.y).toBeGreaterThanOrEqual(coming!.y + coming!.height - 1);
  expect(Math.abs(renewals!.x - coming!.x)).toBeLessThan(2);
  await expect(
    section(page, "coming-up").getByRole("heading", { name: text.comingUp }),
  ).toBeVisible();
  if (isWide(page)) {
    await expect(page.getByTestId("columns-aside").getByTestId("today-renewals")).toBeVisible();
  }
});

test("010 AC-7.4 a renewal due tomorrow with no one on it is in the open-pool section with I'll take it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const home = await house("Renewal pool house", newcomer, outsider, testInfo);
  // Tomorrow, not in 2 days: the open pool takes a to-do once 09:00 on its
  // date is at most 48 hours away, so "in 2 days" only counts after 09:00.
  await renewalOf(home, "Car insurance", 1);
  await openToday(page, outsider);
  const pool = section(page, "open-pool");
  await expect(pool).toContainText("Car insurance");
  await expect(pool.getByRole("button", { name: text.take })).toBeVisible();
  await expect(section(page, "renewals")).toContainText("Car insurance");
});
