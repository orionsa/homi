import type { Browser, Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addExpenseTo,
  addKidTo,
  expect,
  houseOfTwo,
  leaveHouse,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { goTo, hydrated, isHebrew, quickAdd, signInTo, watchCspViolations } from "./helpers";

// Spec 003, T009: adding, seeing, changing, deleting and restoring expenses
// (User Story 1), on both phone profiles and in both languages. Each test has
// a house of its own with the default categories: `newcomer` is its admin and
// `outsider` its adult.

const TEXT = {
  he: {
    money: "כסף",
    amount: "סכום",
    must: "הכרחי",
    nice: "לא הכרחי",
    save: "שמירה",
    moreDetails: "פרטים נוספים",
    tags: "תגיות",
    date: "תאריך",
    paidBy: "מי שילם/ה",
    paymentMethod: "אמצעי תשלום",
    cash: "מזומן",
    description: "תיאור",
    supermarket: "סופר ופארם",
    car: "רכב",
    all: "הכול",
    added: "ההוצאה נוספה",
    saved: "ההוצאה נשמרה",
    delete: "מחיקת ההוצאה",
    deleted: "ההוצאה נמחקה",
    undo: "ביטול",
    restored: "ההוצאה הוחזרה",
    manual: "נוספה ידנית",
    settings: "הגדרות כסף",
    deletedList: "נמחקו",
    restore: "שחזור",
    chooseCategory: "בחרו קטגוריה.",
    tooManyDecimals: "עד שתי ספרות אחרי הנקודה או הפסיק (אגורות).",
    notFound: "הדף לא נמצא",
    notInHouse: "בחרו מישהו שנמצא בבית.",
  },
  en: {
    money: "Money",
    amount: "Amount",
    must: "Must",
    nice: "Nice-to-have",
    save: "Save",
    moreDetails: "More details",
    tags: "Tags",
    date: "Date",
    paidBy: "Paid by",
    paymentMethod: "Payment method",
    cash: "Cash",
    description: "Description",
    supermarket: "Supermarket and pharmacy",
    car: "Car",
    all: "All",
    added: "Expense added",
    saved: "Expense saved",
    delete: "Delete expense",
    deleted: "Expense deleted",
    undo: "Undo",
    restored: "Expense restored",
    manual: "Added by hand",
    settings: "Money settings",
    deletedList: "Deleted",
    restore: "Restore",
    chooseCategory: "Choose a category.",
    tooManyDecimals: "At most two digits after the point or comma (agorot).",
    notFound: "Page not found",
    notInHouse: "Choose someone who is in the house.",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Today and this month in Israel, as the app works them out. */
function todayInIsrael(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts;
}
const thisMonth = () => todayInIsrael().slice(0, 7);
function previousMonth(): string {
  const [year, month] = thisMonth().split("-").map(Number) as [number, number];
  const index = year * 12 + month - 2;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Browsers a test opened for itself, closed after it. */
const closeAfterTest: (() => Promise<void>)[] = [];
test.afterEach(async () => {
  for (const close of closeAfterTest.splice(0)) await close();
});

/** A second phone, signed in as `login` on `path`. */
async function secondPhone(
  browser: Browser,
  testInfo: TestInfo,
  login: E2eNewcomer,
  path: string,
): Promise<Page> {
  const context = await browser.newContext({ ...testInfo.project.use });
  closeAfterTest.push(() => context.close());
  const page = await context.newPage();
  await signInTo(page, login, path);
  await hydrated(page);
  return page;
}

async function moneyHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  const house = await houseOfTwo("Money house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  return house;
}

/** Picks a category in the grid (its radio is drawn by its label). */
async function pickCategory(page: Page, name: string) {
  await page.getByRole("radio", { name }).locator("..").click();
}

/** A row in the month's list of expenses (not in "By category"). */
const moneyRow = (page: Page, text: string | RegExp) =>
  page
    .locator("section[aria-labelledby=month-expenses]")
    .getByRole("listitem")
    .filter({ hasText: text });

test("003 AC-1.1 quick add opens with the amount focused and must selected", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const violations = watchCspViolations(page);
  await moneyHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/");
  await hydrated(page);

  // The frame's "+" (spec 006), then "Expense" (shopping items are the other kind).
  await quickAdd(page, "expense");
  await page.waitForURL(/\/money\/expenses\/new/);
  await hydrated(page);
  const amount = page.getByLabel(text.amount);
  await expect(amount).toBeFocused();
  await expect(amount).toHaveAttribute("inputmode", "decimal");
  await expect(page.getByRole("radio", { name: text.must, exact: true })).toBeChecked();
  await expect(page.getByRole("radio")).not.toHaveCount(0);
  // The details are there, folded away, with their defaults.
  const details = page.getByRole("button", { name: text.moreDetails });
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel(text.date)).toBeHidden();
  // The description and tags are optional but always shown (owner, 2026-12-19).
  await expect(page.getByLabel(text.description, { exact: true })).toBeVisible();
  // The tags field is a combobox; its suggestions list has the same name.
  await expect(page.getByRole("combobox", { name: text.tags, exact: true })).toBeVisible();
  await details.click();
  await expect(page.getByLabel(text.date)).toHaveValue(todayInIsrael());
  expect(violations).toEqual([]);
});

test("003 AC-1.2 a quick-added expense shows at once in the month", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/expenses/new?back=%2F", "/money/expenses/new");
  await hydrated(page);

  // Nothing chosen: both mistakes are explained, nothing is saved.
  await page.getByLabel(text.amount).fill("1.234");
  // Leaving the field shows its message first (so Save doesn't move under the tap).
  await page.getByLabel(text.amount).blur();
  await expect(page.getByText(text.tooManyDecimals)).toBeVisible();
  await page.getByRole("button", { name: text.save }).click();
  await expect(page.getByText(text.tooManyDecimals)).toBeVisible();
  await expect(page.getByText(text.chooseCategory)).toBeVisible();

  await page.getByLabel(text.amount).fill("42.5");
  await pickCategory(page, text.supermarket);
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();

  await goTo(page, text.money);
  await page.waitForURL(/\/money/);
  const row = moneyRow(page, "₪42.50");
  await expect(row).toBeVisible();
  await expect(row).toContainText(text.supermarket);
  await expect(row.getByRole("img", { name: house.adminName })).toBeVisible();
});

test("003 AC-1.4 more details sets date, payer, method, description and for whom", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const kidName = languageOf(testInfo) === "he" ? "נועם" : "Noam";
  await addKidTo(house.houseId, kidName);
  const lastMonth = `${previousMonth()}-15`;
  await signInTo(
    page,
    newcomer,
    `/money/expenses/new?back=${encodeURIComponent("/money")}`,
    "/money/expenses/new",
  );
  await hydrated(page);

  await page.getByLabel(text.amount).fill("120");
  await pickCategory(page, text.car);
  await page.getByRole("radio", { name: text.nice, exact: true }).locator("..").click();
  await page.getByRole("button", { name: text.moreDetails }).click();
  await page.getByLabel(text.date).fill(lastMonth);
  await page.getByLabel(text.paidBy).selectOption({ label: house.adultName });
  await page.getByLabel(text.paymentMethod).selectOption({ label: text.cash });
  await page.getByLabel(text.description).fill("Garage");
  await page.getByRole("checkbox", { name: kidName }).click();
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money");

  // Not this month: last month.
  await expect(moneyRow(page, "Garage")).toHaveCount(0);
  await page.goto(`/money?month=${previousMonth()}`);
  const row = moneyRow(page, "Garage");
  await expect(row).toContainText("₪120.00");
  await expect(row.getByRole("img", { name: house.adultName })).toBeVisible();
  await row.getByRole("link").click();
  await page.waitForURL(/\/money\/expenses\//);
  await hydrated(page);
  await expect(page.getByLabel(text.date)).toHaveValue(lastMonth);
  await expect(page.getByLabel(text.paymentMethod)).toHaveValue("cash");
  await expect(page.getByRole("checkbox", { name: kidName })).toBeChecked();
  await expect(page.getByRole("radio", { name: text.nice, exact: true })).toBeChecked();
});

test("003 AC-1.4 a payer who left the house is refused and the form keeps what was typed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const lastMonth = `${previousMonth()}-15`;
  await signInTo(
    page,
    newcomer,
    `/money/expenses/new?back=${encodeURIComponent("/money")}`,
    "/money/expenses/new",
  );
  await hydrated(page);

  await page.getByLabel(text.amount).fill("120");
  await pickCategory(page, text.car);
  await page.getByRole("radio", { name: text.nice, exact: true }).locator("..").click();
  await page.getByRole("button", { name: text.moreDetails }).click();
  await page.getByLabel(text.date).fill(lastMonth);
  await page.getByLabel(text.paidBy).selectOption({ label: house.adultName });
  await page.getByLabel(text.paymentMethod).selectOption({ label: text.cash });
  await page.getByLabel(text.description).fill("Garage");
  // The payer leaves the house while the form is open: the server refuses it.
  await leaveHouse(house.adultId);
  await page.getByRole("button", { name: text.save }).click();

  // The message shows, and nothing typed is lost: choose another payer and save.
  await expect(page.getByText(text.notInHouse)).toBeVisible();
  await expect(page.getByLabel(text.amount)).toHaveValue("120");
  await expect(page.getByRole("radio", { name: text.car })).toBeChecked();
  await expect(page.getByRole("radio", { name: text.nice, exact: true })).toBeChecked();
  await expect(page.getByLabel(text.date)).toHaveValue(lastMonth);
  await expect(page.getByLabel(text.paidBy)).toHaveValue(house.adultId);
  await expect(page.getByLabel(text.paymentMethod)).toHaveValue("cash");
  await expect(page.getByLabel(text.description)).toHaveValue("Garage");
  await page.getByLabel(text.paidBy).selectOption({ label: house.adminName });
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
});

test("003 AC-1.5 the month lists expenses newest first and filters by category", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const month = "2030-06";
  for (const [day, category, description] of [
    ["03", "supermarket", "First"],
    ["20", "car", "Third"],
    ["11", "supermarket", "Second"],
  ] as const) {
    await addExpenseTo(house.houseId, {
      paidBy: house.adminId,
      category,
      amount: 1000,
      paidOn: `${month}-${day}`,
      description,
    });
  }
  await signInTo(page, newcomer, `/money?month=${month}`, "/money");
  await hydrated(page);
  const list = page.locator("section[aria-labelledby=month-expenses]").getByRole("listitem");
  await expect(list).toHaveText([/Third/, /Second/, /First/]);
  await page
    .locator("section[aria-labelledby=by-category]")
    .getByRole("link", { name: new RegExp(text.supermarket) })
    .click();
  await expect(list).toHaveText([/Second/, /First/]);
  await page.getByRole("link", { name: text.all, exact: true }).click();
  await expect(list).toHaveCount(3);

  // The previous and next months.
  await page
    .getByRole("link", { name: languageOf(testInfo) === "he" ? "החודש הבא" : "Next month" })
    .click();
  await expect(page).toHaveURL(/month=2030-07/);
  await expect(list).toHaveCount(0);
});

test("003 AC-1.6 another member sees the change", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const id = await addExpenseTo(house.houseId, {
    paidBy: house.adultId,
    category: "supermarket",
    amount: 4250,
    paidOn: todayInIsrael(),
    description: "Groceries",
  });
  await signInTo(page, newcomer, `/money/expenses/${id}`);
  await hydrated(page);
  await page.getByLabel(text.amount).fill("40");
  await page.getByLabel(text.paidBy).selectOption({ label: house.adminName });
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
  await expect(moneyRow(page, "Groceries")).toContainText("₪40.00");

  const adult = await secondPhone(browser, testInfo, outsider, "/money");
  const row = moneyRow(adult, "Groceries");
  await expect(row).toContainText("₪40.00");
  await expect(row.getByRole("img", { name: house.adminName })).toBeVisible();
});

test("003 AC-1.7 undo and Deleted restore an expense", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const id = await addExpenseTo(house.houseId, {
    paidBy: house.adminId,
    category: "supermarket",
    amount: 9900,
    paidOn: todayInIsrael(),
    description: "Deleted twice",
  });
  await signInTo(page, newcomer, `/money/expenses/${id}`);
  await hydrated(page);

  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await expect(page.getByText(text.deleted, { exact: true })).toBeVisible();
  await expect(moneyRow(page, "Deleted twice")).toHaveCount(0);
  await page.getByRole("button", { name: text.undo }).click();
  await expect(page.getByText(text.restored, { exact: true })).toBeVisible();
  await expect(moneyRow(page, "Deleted twice")).toContainText("₪99.00");

  // Deleted again: this time from money settings.
  await page.goto(`/money/expenses/${id}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await page.getByRole("link", { name: text.settings }).click();
  await page.getByRole("link", { name: text.deletedList }).click();
  const deleted = page.getByRole("listitem").filter({ hasText: "Deleted twice" });
  await expect(deleted).toContainText("₪99.00");
  await expect(deleted).toContainText(house.adminName);
  await deleted.getByRole("button", { name: new RegExp(text.restore) }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Deleted twice" })).toHaveCount(0);

  await page.goto("/money");
  await expect(moneyRow(page, "Deleted twice")).toContainText("₪99.00");
});

test("003 AC-1.9 an expense says it was added by hand", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const id = await addExpenseTo(house.houseId, {
    paidBy: house.adminId,
    category: "car",
    amount: 100,
    paidOn: todayInIsrael(),
  });
  await signInTo(page, newcomer, `/money/expenses/${id}`);
  await hydrated(page);
  await expect(page.getByText(text.manual)).toBeVisible();

  // Another house's expense, or an id that doesn't exist: page not found.
  // (Pages under the members' layout answer 200 with the not-found page; see T010 of spec 002.)
  await page.goto("/money/expenses/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: text.notFound })).toBeVisible();
});
