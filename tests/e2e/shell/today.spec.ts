import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addDefaultCategories,
  addEventTo,
  addShoppingTo,
  addTaskTo,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "../fixtures";
import { hydrated, isHebrew, isWide, signInTo } from "../helpers";

// Spec 008, T019 (AC-8.1 – AC-8.8): Today's sections on phones and
// computers, in Hebrew and English. Each test makes its own house of two (the
// newcomer is its admin, the outsider an adult, Asia/Jerusalem) and opens
// Today as the adult. That the switches hide the sections is in
// tests/e2e/production/today.spec.ts (AC-8.9).

const TEXT = {
  he: {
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
