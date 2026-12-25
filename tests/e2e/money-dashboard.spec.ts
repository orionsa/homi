import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addBudgetTo,
  addDefaultCategories,
  addExpenseTo,
  addFinishedTrip,
  addShoppingTo,
  addTagTo,
  archiveTagIn,
  createNewcomer,
  expect,
  houseOfTwo,
  removeNewcomer,
  seedMoneyIn,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { designOf, hydrated, isHebrew, signInTo } from "./helpers";
import { addMonths, thisMonth } from "./money-dates";

// Spec 009: the dashboard at the top of the money screen (T011 and the tasks
// after it), on the seeded months of example money (scripts/seed-money.ts:
// last month L and this month T, totals worked out by hand there) in a house
// of the test's own. Locally the `dashboard` switch is on.

const TEXT = {
  he: {
    stores: "חנויות",
    tags: "תגיות",
    upcoming: "הוצאות גדולות בקרוב",
    twoTrips: "2 קניות · ₪250.00 לקנייה",
    about: "בערך",
    income: "הכנסות",
    expenses: "הוצאות",
    left: "נשאר",
    notYetReal: "מזה ₪4,650.00 משוער או צפוי",
    supermarket: "סופר ופארם",
    foodOut: "אוכל בחוץ",
    bills: "חשבונות",
    leisure: "פנאי",
    pieLabel: "הוצאות לפי קטגוריה",
    trend: "12 החודשים האחרונים",
    overBudget: "חריגה מהתקציב",
    closeToBudget: "קרוב לתקציב",
    of: "מתוך",
    left87: "נשארו ₪87.60",
    total: "קטגוריות עם תקציב: ₪1,056.90 מתוך ₪1,680.00",
    noBudgets: "לא הוגדרו תקציבים",
    setBudgets: "הגדרת תקציבים",
    empty: "אין עדיין כלום בחודש הזה",
    addExpense: "+ הוצאה",
    previousMonth: "החודש הקודם",
  },
  en: {
    stores: "Stores",
    tags: "Tags",
    upcoming: "Upcoming large expenses",
    twoTrips: "2 trips · ₪250.00 a trip",
    about: "About",
    income: "Income",
    expenses: "Expenses",
    left: "What's left",
    notYetReal: "₪4,650.00 of it estimated or expected",
    supermarket: "Supermarket and pharmacy",
    foodOut: "Food out",
    bills: "Bills",
    leisure: "Leisure",
    pieLabel: "Expenses by category",
    trend: "The last 12 months",
    overBudget: "Over budget",
    closeToBudget: "Close to budget",
    of: "of",
    left87: "₪87.60 left",
    total: "Budgeted categories: ₪1,056.90 of ₪1,680.00",
    noBudgets: "No budgets set",
    setBudgets: "Set budgets",
    empty: "Nothing in this month yet",
    addExpense: "+ Expense",
    previousMonth: "Previous month",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/**
 * A house of the test's own with the seeded months and budgets:
 * Supermarket ₪600 and Bills ₪1,000 from this month, Food out ₪150 from
 * last month and ₪80 from this month. This month that's Supermarket
 * ₪512.40 (85%, warning), Food out ₪94.50 (over), Bills ₪450.00 (all of it
 * the electricity estimate).
 */
async function seededHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  const house = await houseOfTwo("Dashboard house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await seedMoneyIn(house);
  const T = thisMonth();
  await addBudgetTo(house.houseId, "food_out", 15000, addMonths(T, -1));
  await addBudgetTo(house.houseId, "food_out", 8000, T);
  await addBudgetTo(house.houseId, "supermarket", 60000, T);
  await addBudgetTo(house.houseId, "bills", 100000, T);
  return house;
}

/** A summary tile's amount: the term's definition. */
const tile = (page: Page, name: string) =>
  page.locator("dl div").filter({ has: page.getByRole("term").getByText(name, { exact: true }) });
/** The month's expenses: a tile, or in the new look the summary card above the tiles (spec 012, AC-3.5). */
const expenses = (page: Page, name: string, testInfo: TestInfo) =>
  designOf(testInfo) === "look" ? page.getByTestId("summary-card") : tile(page, name);

const pie = (page: Page) => page.locator("section[aria-labelledby=by-category]");
const budgets = (page: Page) => page.locator("section[aria-labelledby=budgets]");
const bar = (page: Page, name: string) =>
  budgets(page).locator("li[data-budget]").filter({ hasText: name });
const trend = (page: Page) => page.locator("section[aria-labelledby=trend]");
const listItems = (page: Page) =>
  page.locator("section[aria-labelledby=month-expenses]").getByRole("listitem");

test("009 AC-3.1 the dashboard opens on this month and follows the month picker with the list under it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  // This month: the tiles, then the list under the same picker.
  await expect(expenses(page, text.expenses, testInfo)).toContainText("₪7,486.90");
  await expect(listItems(page).filter({ hasText: "Falafel" })).toHaveCount(1);
  // The order on a phone: tiles, pie, must or nice, budgets, trend, list.
  const tops = [];
  for (const id of ["by-category", "must-or-nice", "budgets", "trend", "month-expenses"]) {
    tops.push((await page.locator(`section[aria-labelledby=${id}]`).boundingBox())!.y);
  }
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);

  await page.getByRole("link", { name: text.previousMonth }).click();
  await expect(page).toHaveURL(new RegExp(`month=${addMonths(thisMonth(), -1)}`));
  await expect(expenses(page, text.expenses, testInfo)).toContainText("₪9,106.95");
  await expect(listItems(page).filter({ hasText: "Groceries" })).toHaveCount(1);
  await expect(listItems(page).filter({ hasText: "Falafel" })).toHaveCount(0);
});

test("009 AC-3.2 the tiles show the month's income, expenses, what's left and the estimated part", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await expect(tile(page, text.income)).toContainText("₪21,673.00");
  await expect(expenses(page, text.expenses, testInfo)).toContainText("₪7,486.90");
  await expect(tile(page, text.left)).toContainText("₪14,186.10");
  await expect(page.getByText(text.notYetReal, { exact: true })).toBeVisible();
});

test("009 AC-3.3 a pie row opens the list filtered to its category; 009 AC-3.4 must plus nice-to-have equals the expenses", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  // AC-3.4: ₪5,442.40 + ₪2,044.50 = ₪7,486.90.
  const mustOrNice = page.locator("section[aria-labelledby=must-or-nice]");
  await expect(mustOrNice).toContainText("₪5,442.40");
  await expect(mustOrNice).toContainText("₪2,044.50");
  // AC-3.3: the pie's rows, largest first, add up to the expenses.
  await expect(pie(page).locator("li[data-slice]").first()).toContainText("₪4,200.00");
  await pie(page)
    .getByRole("link", { name: new RegExp(text.supermarket) })
    .click();
  await expect(page).toHaveURL(/category=/);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page).first()).toContainText("Weekly shop");
});

test("009 AC-3.5 the trend has 12 months ending at the picked month", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  await seededHouse(newcomer, outsider, testInfo);
  const T = thisMonth();
  await signInTo(page, newcomer, "/money");
  const months = trend(page).locator("li[data-month]");
  await expect(months).toHaveCount(12);
  await expect(months.first()).toHaveAttribute("data-month", addMonths(T, -11));
  await expect(months.last()).toHaveAttribute("data-month", T);
  // Before the house's first data: a gap, not ₪0.
  await expect(months.first()).toHaveAttribute("data-empty", "true");
  await expect(months.last()).toHaveAttribute("data-empty", "false");

  // 13 months back: every month of the trend is before the first data.
  await page.goto(`/money?month=${addMonths(T, -13)}`);
  await expect(trend(page).locator("li[data-month]")).toHaveCount(12);
  await expect(trend(page).locator('li[data-empty="false"]')).toHaveCount(0);
});

test("009 AC-3.6 the electricity estimate is hatched and labelled", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await expect(page.getByText(text.notYetReal, { exact: true })).toBeVisible();
  await expect(pie(page).locator('path[data-part="estimate"]').first()).toBeAttached();
  await expect(bar(page, text.bills).locator('[data-part="estimate"]')).toBeAttached();
  await expect(
    trend(page).locator(`li[data-month="${thisMonth()}"] [data-part="estimate"]`),
  ).toBeAttached();
});

test("009 AC-3.7 an empty month offers adding an expense", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money?month=${addMonths(thisMonth(), 2)}`, "/money");
  await expect(page.getByText(text.empty)).toBeVisible();
  await expect(page.getByRole("link", { name: text.addExpense })).toHaveAttribute(
    "href",
    "/money/expenses/new",
  );
  await expect(tile(page, text.income)).toHaveCount(0);
});

test("009 AC-3.8 a later refund lowers its expense's month on the dashboard", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  // The ₪2,450.00 flight last month, ₪600.00 refunded this month.
  await signInTo(page, newcomer, `/money?month=${addMonths(thisMonth(), -1)}`, "/money");
  await expect(pie(page).locator("li[data-slice]").filter({ hasText: text.leisure })).toContainText(
    "₪1,850.00",
  );
  await page.goto("/money");
  await expect(pie(page).locator("li[data-slice]").filter({ hasText: text.leisure })).toContainText(
    "₪1,800.00",
  );
  await expect(expenses(page, text.expenses, testInfo)).toContainText("₪7,486.90");
});

test("009 AC-3.9 the pie's and trend's amounts are readable in their tables", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  const pieTable = page.getByRole("table", { name: text.pieLabel });
  await expect(pieTable).toContainText("₪4,200.00");
  await expect(pieTable).toContainText("₪512.40");
  const trendTable = page.getByRole("table", { name: text.trend });
  await expect(trendTable).toContainText("₪21,673.00");
  await expect(trendTable).toContainText("₪7,486.90");
});

test("009 AC-4.1 budget bars show spent, budget, percent and what's left or over; 009 AC-4.3 an over-budget bar says Over budget", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  // Largest percentage first: Food out (118%), Supermarket (85%), Bills (45%).
  const rows = budgets(page).locator("li[data-budget]");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText(text.foodOut);
  await expect(rows.nth(1)).toContainText(text.supermarket);
  await expect(rows.nth(2)).toContainText(text.bills);

  const supermarket = bar(page, text.supermarket);
  await expect(supermarket).toContainText(`₪512.40 ${text.of} ₪600.00 (85%)`);
  await expect(supermarket).toContainText(text.left87);
  await expect(supermarket).toContainText(text.closeToBudget);
  await expect(supermarket).toHaveAttribute("data-tone", "warning");

  const foodOut = bar(page, text.foodOut);
  await expect(foodOut).toContainText(`₪94.50 ${text.of} ₪80.00 (118%)`);
  await expect(foodOut).toContainText(text.overBudget);
  await expect(foodOut).toContainText("₪14.50");
  await expect(foodOut).toHaveAttribute("data-tone", "over");
});

test("009 AC-4.2 a bar's spent amount equals the pie row's; 009 AC-4.4 the total line is shown", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  for (const [name, amount] of [
    [text.supermarket, "₪512.40"],
    [text.foodOut, "₪94.50"],
    [text.bills, "₪450.00"],
  ] as const) {
    await expect(pie(page).locator("li[data-slice]").filter({ hasText: name })).toContainText(
      amount,
    );
    await expect(bar(page, name)).toContainText(amount);
  }
  await expect(budgets(page)).toContainText(text.total);
});

test("009 AC-4.5 a month without budgets links to Budgets; 009 AC-4.6 a past month's bar uses its old budget", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  const T = thisMonth();
  // Last month: Food out's ₪150 budget from then, not this month's ₪80.
  await signInTo(page, newcomer, `/money?month=${addMonths(T, -1)}`, "/money");
  await expect(budgets(page).locator("li[data-budget]")).toHaveCount(1);
  await expect(bar(page, text.foodOut)).toContainText(`₪186.00 ${text.of} ₪150.00`);
  // The month before: no budgets yet.
  await page.goto(`/money?month=${addMonths(T, -2)}`);
  await expect(budgets(page)).toContainText(text.noBudgets);
  await expect(budgets(page).getByRole("link", { name: text.setBudgets })).toHaveAttribute(
    "href",
    "/money/settings/budgets",
  );
});

test("009 AC-8.2 House B's dashboard shows nothing of House A", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  // House A: the seeded months and budgets. House B: a new, empty house of two other logins.
  await seededHouse(newcomer, outsider, testInfo);
  const adminB = await createNewcomer(false);
  const adultB = await createNewcomer(false);
  try {
    const houseB = await houseOfTwo("Dashboard house B", adminB, adultB, languageOf(testInfo));
    await addDefaultCategories(houseB.houseId);
    await signInTo(page, adminB, "/money");
    await expect(page.getByText(text.empty)).toBeVisible();
    await expect(budgets(page)).toContainText(text.noBudgets);
    await expect(pie(page)).toHaveCount(0);
    await expect(page.getByText("Weekly shop")).toHaveCount(0);
    await expect(page.getByText("₪7,486.90")).toHaveCount(0);
  } finally {
    await removeNewcomer(adminB);
    await removeNewcomer(adultB);
  }
});

// T012: stores, tags and upcoming large expenses (User Stories 5 and 6).

/**
 * A house of its own with: two Shufersal trips this month (₪300 and ₪200),
 * a hand-entered ₪120 Rami Levy expense (no trip), the tag "Kitchen" on it
 * and an archived tag; a yearly bill due in two months, a variable
 * every-2-months bill due next month, and a monthly bill.
 */
async function storesTagsAndBills(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
) {
  const house = await houseOfTwo("Dashboard lists house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const T = thisMonth();
  const supermarket = await addShoppingTo(house.houseId, {});
  for (const [day, must] of [
    ["01", 30000],
    ["02", 20000],
  ] as const) {
    await addFinishedTrip(house.houseId, supermarket.listId, {
      finishedBy: house.adminId,
      storeName: "Shufersal",
      must,
      notMust: 0,
      finishedAt: new Date(`${T}-${day}T10:00:00Z`),
      items: [{ name: "Milk", group: "dairy", bought: true }],
    });
  }
  const hardware = await addExpenseTo(house.houseId, {
    paidBy: house.adultId,
    category: "supermarket",
    amount: 12000,
    paidOn: `${T}-01`,
    description: "Hand-entered",
    store: "Rami Levy",
  });
  const kitchen = await addTagTo(house.houseId, "Kitchen", [hardware]);
  const archived = await addTagTo(house.houseId, "Old trip", [hardware]);
  await archiveTagIn(archived);
  const insurance = await addBillTo(house.houseId, {
    name: "Car insurance",
    amount: 420000,
    category: "car",
    payerId: house.adminId,
    frequency: "yearly",
    firstDueOn: `${addMonths(T, 2)}-10`,
    isFixed: true,
  });
  const water = await addBillTo(house.houseId, {
    name: "Water",
    amount: 31000,
    category: "bills",
    payerId: house.adminId,
    frequency: "bimonthly",
    firstDueOn: `${addMonths(T, 1)}-05`,
    isFixed: false,
  });
  await addBillTo(house.houseId, {
    name: "Internet",
    amount: 9900,
    category: "bills",
    payerId: house.adminId,
    frequency: "monthly",
    firstDueOn: `${addMonths(T, 1)}-05`,
    isFixed: true,
  });
  return { house, kitchen, insurance, water };
}

const part = (page: Page, id: string) => page.locator(`section[aria-labelledby=${id}]`);

test("009 AC-5.1 stores are listed by spending; 009 AC-5.2 a store shows trips and average per trip", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await storesTagsAndBills(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  const stores = part(page, "stores").locator("li[data-store]");
  await expect(part(page, "stores").getByRole("heading", { name: text.stores })).toBeVisible();
  await expect(stores).toHaveCount(2);
  // AC-5.1: Shufersal ₪500.00, then Rami Levy ₪120.00.
  await expect(stores.nth(0)).toContainText("Shufersal");
  await expect(stores.nth(0)).toContainText("₪500.00");
  await expect(stores.nth(1)).toContainText("Rami Levy");
  await expect(stores.nth(1)).toContainText("₪120.00");
  // AC-5.2: trips and average only for the trips' store.
  await expect(stores.nth(0)).toContainText(text.twoTrips);
  await expect(stores.nth(1)).not.toContainText("·");
});

test("009 AC-5.3 a tag shows its all-time total and opens its page", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { kitchen } = await storesTagsAndBills(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  const tags = part(page, "tags");
  await expect(tags.getByRole("heading", { name: text.tags })).toBeVisible();
  await expect(tags.getByRole("listitem")).toHaveCount(1);
  await expect(tags).toContainText("Kitchen");
  await expect(tags).toContainText("₪120.00");
  await expect(tags).not.toContainText("Old trip");
  await tags.getByRole("link", { name: /Kitchen/ }).click();
  await page.waitForURL(`**/money/tags/${kitchen}`);
});

test("009 AC-5.4 an empty stores or tags part is hidden", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  // The seeded months have a tag but no store; a fresh house has neither.
  await seededHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await expect(part(page, "by-category")).toBeVisible();
  await expect(part(page, "stores")).toHaveCount(0);
  await expect(part(page, "tags")).toHaveCount(1);
  // Two months ahead: still no store; tags are all-time, so they stay.
  await page.goto(`/money?month=${addMonths(thisMonth(), 2)}`);
  await expect(part(page, "stores")).toHaveCount(0);
});

test("009 AC-6.1 upcoming lists the yearly and every-2-months bills due in the next 3 months; 009 AC-6.4 an upcoming payment opens its bill", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { water } = await storesTagsAndBills(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  const upcoming = part(page, "upcoming");
  await expect(upcoming.getByRole("heading", { name: text.upcoming })).toBeVisible();
  const rows = upcoming.getByRole("listitem");
  // Soonest first: water next month (an estimate, "About"), the insurance,
  // then water again: every 2 months, its next payment is in the window too.
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Water");
  await expect(rows.nth(0)).toContainText("₪310.00");
  await expect(rows.nth(0)).toContainText(text.about);
  await expect(rows.nth(1)).toContainText("Car insurance");
  await expect(rows.nth(1)).toContainText("₪4,200.00");
  await expect(rows.nth(1)).not.toContainText(text.about);
  await expect(rows.nth(2)).toContainText("Water");
  await expect(rows.nth(2)).toContainText(text.about);
  await expect(upcoming).not.toContainText("Internet");
  // AC-6.4
  await rows.nth(0).getByRole("link").click();
  await page.waitForURL(`**/money/bills/${water}`);
});

test("009 AC-6.3 a past month has no upcoming part", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  await storesTagsAndBills(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, `/money?month=${addMonths(thisMonth(), -1)}`, "/money");
  await expect(page.locator("section[aria-labelledby=budgets]")).toBeVisible();
  await expect(part(page, "upcoming")).toHaveCount(0);
});

// T014: "Compared with" (User Story 9).

/** A month's name as the app writes it: "March 2027", "מרץ 2027". */
function monthName(month: string, testInfo: TestInfo): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return new Intl.DateTimeFormat(languageOf(testInfo), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, number - 1, 1)));
}

test("009 AC-9.6 the switch moves between last month and last year, and the comparison's amounts are in its table", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = languageOf(testInfo) === "he";
  await seededHouse(newcomer, outsider, testInfo);
  const L = addMonths(thisMonth(), -1);
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  const comparison = part(page, "comparison");
  const title = `${hebrew ? "בהשוואה ל" : "Compared with "}${monthName(L, testInfo)}`;
  await expect(comparison.getByRole("heading", { name: title })).toBeVisible();
  // This month against last month: Leisure ₪1,800 against ₪1,850, Gifts new.
  const table = page.getByRole("table", { name: title });
  await expect(table).toContainText("-₪50.00");
  await expect(table).toContainText("-3%");
  await expect(table).toContainText(hebrew ? "חדש" : "new");
  await expect(comparison).toContainText(hebrew ? "כולל הערכות" : "Includes estimates");

  // Same month last year: before the house's first data.
  await comparison
    .getByRole("link", { name: hebrew ? "אותו חודש בשנה שעברה" : "Same month last year" })
    .click();
  await expect(page).toHaveURL(/compare=year/);
  await expect(part(page, "comparison")).toContainText(
    hebrew ? "אין עם מה להשוות" : "Nothing to compare with",
  );
  await part(page, "comparison")
    .getByRole("link", { name: hebrew ? "חודש קודם" : "Last month" })
    .click();
  await expect(page).not.toHaveURL(/compare=year/);
  await expect(part(page, "comparison").getByRole("heading", { name: title })).toBeVisible();
});

// T015: a category over time (User Story 10).

test("009 AC-10.4 a budget bar and Over time open the category's page, and a column opens the filtered list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const hebrew = languageOf(testInfo) === "he";
  await seededHouse(newcomer, outsider, testInfo);
  const T = thisMonth();
  const L = addMonths(T, -1);
  await signInTo(page, newcomer, "/money");
  await hydrated(page);

  // Food out's bar: its page on this month, 12 columns, the budget line.
  await bar(page, text.foodOut).getByRole("link", { name: text.foodOut }).click();
  await page.waitForURL(new RegExp(`/money/categories/[^?]+\\?month=${T}`));
  await expect(page.getByRole("heading", { name: text.foodOut, level: 1 })).toBeVisible();
  const columns = page.locator("section[aria-labelledby=category-months] li[data-month]");
  await expect(columns).toHaveCount(12);
  // AC-10.2 in words: over ₪150 last month (₪186) and ₪80 this month (₪94.50).
  const over = page.locator("#category-over");
  await expect(over).toContainText(monthName(L, testInfo));
  await expect(over).toContainText(monthName(T, testInfo));
  const chartTable = page.getByRole("table", { name: new RegExp(text.foodOut) });
  await expect(chartTable).toContainText("₪186.00");
  await expect(chartTable).toContainText("₪150.00");
  // The 12 months' total: ₪186.00 + ₪94.50.
  await expect(page.locator("section[aria-labelledby=category-figures]")).toContainText("₪280.50");

  // A column opens that month's list, filtered to Food out.
  await page.getByRole("link", { name: monthName(L, testInfo), exact: true }).click();
  await page.waitForURL(new RegExp(`month=${L}&category=`));
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page).first()).toContainText("Pizza night");

  // "Over time" beside the list's filter: Food out's page again.
  await page.getByRole("link", { name: hebrew ? "לאורך זמן" : "Over time" }).click();
  await page.waitForURL(new RegExp(`/money/categories/[^?]+\\?month=${L}`));
  await expect(page.getByRole("heading", { name: text.foodOut, level: 1 })).toBeVisible();
});

// T017: the year at a glance (User Story 12).

const yearText = {
  he: { year: "שנה", title: "השנה", previous: "השנה הקודמת", saved: "נחסך" },
  en: { year: "Year", title: "The year", previous: "Previous year", saved: "Saved" },
};

test("009 AC-12.1 the Year link opens this year and the year picker moves", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = yearText[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  const year = Number(thisMonth().slice(0, 4));
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  await page.getByRole("link", { name: text.year, exact: true }).click();
  await page.waitForURL(`**/money/year?year=${year}`);
  await expect(page.getByRole("heading", { name: text.title, level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: text.year })).toContainText(String(year));
  await expect(tile(page, text.saved)).toBeVisible();
  await page.getByRole("link", { name: text.previous }).click();
  await page.waitForURL(`**/money/year?year=${year - 1}`);
  await expect(page.getByRole("navigation", { name: text.year })).toContainText(String(year - 1));
});

test("009 AC-12.3 a month column opens the dashboard on it and empty months are gaps", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  await seededHouse(newcomer, outsider, testInfo);
  const T = thisMonth();
  await signInTo(page, newcomer, `/money/year?year=${T.slice(0, 4)}`, "/money/year");
  const months = page.locator("section[aria-labelledby=year-months] li[data-month]");
  await expect(months).toHaveCount(12);
  // The seeded data spans about four months: the rest are gaps, not ₪0.
  await expect(months.and(page.locator('[data-empty="true"]'))).not.toHaveCount(0);
  const current = page.locator(`section[aria-labelledby=year-months] li[data-month="${T}"]`);
  await expect(current).toHaveAttribute("data-empty", "false");
  await current.getByRole("link").click();
  await page.waitForURL(`**/money?month=${T}`);
  await expect(page.locator("section[aria-labelledby=trend]")).toBeVisible();
});

test("009 AC-12.4 a category opens its page", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await seededHouse(newcomer, outsider, testInfo);
  const T = thisMonth();
  await signInTo(page, newcomer, `/money/year?year=${T.slice(0, 4)}`, "/money/year");
  await hydrated(page);
  const rows = page.locator("section[aria-labelledby=year-categories] li[data-category]");
  await expect(rows.first()).toBeVisible();
  await rows.filter({ hasText: text.supermarket }).getByRole("link").click();
  await page.waitForURL(new RegExp(`/money/categories/[^?]+\\?month=${T}`));
  await expect(page.getByRole("heading", { name: text.supermarket, level: 1 })).toBeVisible();
});

test("009 AC-12.5 the year's figures are readable in their tables", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = languageOf(testInfo) === "he";
  await seededHouse(newcomer, outsider, testInfo);
  const T = thisMonth();
  const year = T.slice(0, 4);
  await signInTo(page, newcomer, `/money/year?year=${year}`, "/money/year");
  const months = page.getByRole("table", {
    name: hebrew ? `${year} חודש אחרי חודש` : `${year} month by month`,
  });
  // This month's income and expenses, as on its dashboard.
  await expect(months).toContainText("₪21,673.00");
  await expect(months).toContainText("₪7,486.90");
  const split = page.locator("section[aria-labelledby=must-or-nice]").getByRole("table");
  await expect(split).toBeAttached();
  await expect(split).toContainText(hebrew ? "הכרחי" : "Must");
});
