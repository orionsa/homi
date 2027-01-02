import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addDefaultCategories,
  expect,
  houseOfTwo,
  leaveHouse,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo, watchCspViolations } from "./helpers";
import { addMonths, shown, thisMonth } from "./money-dates";

// Spec 003, T012: the bills screens and the "Bills waiting for you" card
// (User Story 3), on both phone profiles and in both languages. Each test
// has a house of its own: `newcomer` is its admin, `outsider` its adult.

const TEXT = {
  he: {
    bills: "תשלומים קבועים",
    addBill: "תשלום",
    name: "שם",
    amount: "סכום לכל תשלום",
    bimonthly: "כל חודשיים",
    monthly: "כל חודש",
    variable: "משתנה",
    fixed: "קבוע",
    spread: "מחולק על החודשים שהוא מכסה",
    paidMonth: "בחודש התשלום",
    before: "החודשים שלפני התשלום",
    perMonth: "₪840.00 כל חודשיים = ₪420.00 לחודש",
    firstDueOn: "תאריך התשלום הראשון",
    paidBy: "מי שילם/ה",
    save: "שמירת התשלום",
    added: "התשלום נוסף",
    bills_: "חשבונות",
    all: "הכול",
    subscriptions: "מנויים",
    waiting: "תשלומים שמחכים לך",
    paid: "שולם",
    confirmed: "נשמר כהוצאה",
    enterAmount: "הזנת סכום",
    realAmount: "הסכום האמיתי",
    expected: "צפוי",
    estimate: "הערכה",
    fromBill: "מתשלום קבוע",
    next: (date: string) => `התשלום הבא ב־${date}`,
    notInHouse: "בחרו מישהו שנמצא בבית.",
  },
  en: {
    bills: "Recurring bills",
    addBill: "Bill",
    name: "Name",
    amount: "Amount per payment",
    bimonthly: "Every 2 months",
    monthly: "Monthly",
    variable: "Variable",
    fixed: "Fixed",
    spread: "Spread over the months it covers",
    paidMonth: "In the month paid",
    before: "The months before payment",
    perMonth: "₪840.00 Every 2 months = ₪420.00 a month",
    firstDueOn: "First payment date",
    paidBy: "Paid by",
    save: "Save bill",
    added: "Bill added",
    bills_: "Bills",
    all: "All",
    subscriptions: "Subscriptions",
    waiting: "Bills waiting for you",
    paid: "Paid",
    confirmed: "Saved as an expense",
    enterAmount: "Enter amount",
    realAmount: "The real amount",
    expected: "Expected",
    estimate: "Estimate",
    fromBill: "From a recurring bill",
    next: (date: string) => `Next payment ${date}`,
    notInHouse: "Choose someone who is in the house.",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function moneyHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  const house = await houseOfTwo("Bills house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  return house;
}

const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const choose = (page: Page, name: string) => radio(page, name).locator("..").click();
const waitingCard = (page: Page) => page.locator("section[aria-labelledby=waiting-bills]");
const monthRows = (page: Page, text: string) =>
  page
    .locator("section[aria-labelledby=month-expenses]")
    .getByRole("listitem")
    .filter({ hasText: text });

test("003 AC-3.1 setting up a bill with frequency defaults", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const violations = watchCspViolations(page);
  await moneyHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/bills");
  await hydrated(page);
  await page.getByRole("link", { name: text.addBill, exact: true }).click();
  await page.waitForURL(/\/money\/bills\/new/);
  await hydrated(page);

  // Monthly: counted in the month paid. Every 2 months: spread, before.
  await expect(radio(page, text.paidMonth)).toBeChecked();
  await choose(page, text.bimonthly);
  await expect(radio(page, text.spread)).toBeChecked();
  await expect(radio(page, text.before)).toBeChecked();
  await choose(page, text.monthly);
  await expect(radio(page, text.paidMonth)).toBeChecked();
  await choose(page, text.bimonthly);

  await page.getByLabel(text.name).fill("Electricity");
  await page.getByLabel(text.amount).fill("840");
  await expect(page.getByText(text.perMonth)).toBeVisible();
  await choose(page, text.bills_);
  await choose(page, text.variable);
  const firstDue = `${addMonths(thisMonth(), 1)}-15`;
  await page.getByLabel(text.firstDueOn).fill(firstDue);
  await page.getByRole("button", { name: text.save }).click();

  await page.waitForURL(/\/money\/bills\/[0-9a-f-]{36}$/);
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Electricity" })).toBeVisible();
  await expect(page.getByText(text.next(shown(firstDue)))).toBeVisible();
  expect(violations).toEqual([]);
});

test("003 AC-3.1 a payer who left the house is refused and the form keeps what was typed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  await signInTo(page, newcomer, "/money/bills/new");
  await hydrated(page);
  await page.getByLabel(text.name).fill("Electricity");
  await page.getByLabel(text.amount).fill("840");
  await choose(page, text.bimonthly);
  await choose(page, text.bills_);
  await choose(page, text.variable);
  const firstDue = `${addMonths(thisMonth(), 1)}-15`;
  await page.getByLabel(text.firstDueOn).fill(firstDue);
  await page.getByLabel(text.paidBy).selectOption({ label: house.adultName });
  // The payer leaves the house while the form is open: the server refuses it.
  await leaveHouse(house.adultId);
  await page.getByRole("button", { name: text.save }).click();

  // The message shows, and nothing typed is lost: choose another payer and save.
  await expect(page.getByText(text.notInHouse)).toBeVisible();
  await expect(page.getByLabel(text.name)).toHaveValue("Electricity");
  await expect(page.getByLabel(text.amount)).toHaveValue("840");
  await expect(radio(page, text.bimonthly)).toBeChecked();
  await expect(radio(page, text.bills_)).toBeChecked();
  await expect(radio(page, text.variable)).toBeChecked();
  await expect(page.getByLabel(text.firstDueOn)).toHaveValue(firstDue);
  await expect(page.getByLabel(text.paidBy)).toHaveValue(house.adultId);
  await page.getByLabel(text.paidBy).selectOption({ label: house.adminName });
  await page.getByRole("button", { name: text.save }).click();
  await page.waitForURL(/\/money\/bills\/[0-9a-f-]{36}$/);
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
});

test("003 AC-3.11 the bills list", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const firstDue = `${addMonths(thisMonth(), 1)}-05`;
  await addBillTo(house.houseId, {
    name: "Streaming",
    amount: 4990,
    category: "subscriptions",
    payerId: house.adminId,
    frequency: "monthly",
    firstDueOn: firstDue,
    isFixed: true,
  });
  await signInTo(page, newcomer, "/money");
  await page.getByRole("link", { name: text.bills, exact: true }).click();
  const row = page.getByRole("listitem").filter({ hasText: "Streaming" });
  await expect(row).toContainText("₪49.90");
  await expect(row).toContainText(text.monthly);
  await expect(row).toContainText(text.next(shown(firstDue)));
  await expect(row).toContainText(text.fixed);
});

test("2027-01-02 the bills per month by category, and the list of one category", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const bill = { payerId: house.adminId, firstDueOn: `${addMonths(thisMonth(), 1)}-05` };
  await addBillTo(house.houseId, {
    ...bill,
    name: "Streaming",
    amount: 4990,
    category: "subscriptions",
    frequency: "monthly",
    isFixed: true,
  });
  await addBillTo(house.houseId, {
    ...bill,
    name: "Electricity",
    amount: 84000,
    category: "bills",
    frequency: "bimonthly",
    isFixed: false,
  });
  await signInTo(page, newcomer, "/money/bills");
  const pie = page.locator("section[aria-labelledby=by-category]");
  const slices = pie.locator("li[data-slice]");
  // ₪840 every 2 months is ₪420 a month; a variable amount is drawn as an estimate.
  await expect(slices).toHaveCount(2);
  await expect(slices.nth(0)).toContainText(text.bills_);
  await expect(slices.nth(0)).toContainText("₪420.00");
  await expect(slices.nth(1)).toContainText("₪49.90");
  await expect(pie.locator('path[data-part="estimate"]')).toHaveCount(1);

  const rows = page.locator("#bills-list").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await slices.nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/category=/);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Streaming");
  await expect(slices).toHaveCount(2);
  await page.locator("#bills-list").getByRole("link", { name: text.all, exact: true }).click();
  await expect(rows).toHaveCount(2);
});

test("003 AC-3.6 the waiting card on home and money", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  await addBillTo(house.houseId, {
    name: "Cleaner",
    amount: 40000,
    category: "home_maintenance",
    payerId: house.adminId,
    frequency: "monthly",
    firstDueOn: `${addMonths(thisMonth(), -2)}-01`,
    isFixed: true,
  });
  await signInTo(page, newcomer, "/");
  // Three payments waiting: two months ago, last month and this month.
  await expect(waitingCard(page).getByRole("heading", { name: text.waiting })).toBeVisible();
  await expect(waitingCard(page).getByRole("listitem")).toHaveCount(3);
  await page.goto("/money");
  await expect(waitingCard(page).getByRole("listitem")).toHaveCount(3);
});

test("003 AC-3.3 Paid from the waiting card", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  await addBillTo(house.houseId, {
    name: "Gym",
    amount: 15000,
    category: "subscriptions",
    payerId: house.adultId,
    frequency: "monthly",
    firstDueOn: `${thisMonth()}-01`,
    isFixed: true,
  });
  await signInTo(page, newcomer, "/money");
  await hydrated(page);
  await expect(monthRows(page, "Gym")).toContainText(text.expected);
  await waitingCard(page)
    .getByRole("button", { name: new RegExp(text.paid) })
    .click();
  await expect(page.getByText(text.confirmed, { exact: true })).toBeVisible();
  await expect(waitingCard(page)).toHaveCount(0);
  await expect(monthRows(page, "Gym")).toContainText("₪150.00");
  await expect(monthRows(page, "Gym")).not.toContainText(text.expected);
});

test("003 AC-1.9 an expense from a bill links to it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const billId = await addBillTo(house.houseId, {
    name: "Insurance",
    amount: 21000,
    category: "housing",
    payerId: house.adminId,
    frequency: "monthly",
    firstDueOn: `${thisMonth()}-01`,
    isFixed: true,
  });
  await signInTo(
    page,
    newcomer,
    `/money/bills/${billId}/${thisMonth()}`,
    `/money/bills/${billId}/${thisMonth()}`,
  );
  await hydrated(page);
  await page.getByRole("button", { name: text.paid, exact: true }).click();
  await page.waitForURL((url) => url.pathname === `/money/bills/${billId}`);
  await page.goto("/money");
  await monthRows(page, "Insurance").getByRole("link").click();
  await page.waitForURL(/\/money\/expenses\//);
  await expect(page.getByText(text.fromBill, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /Insurance/ }).click();
  await page.waitForURL((url) => url.pathname === `/money/bills/${billId}`);
});

test("003 AC-3.7 enter amount replaces the estimates", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  // Every 2 months, spread over the 2 months before; due on the 1st of this month.
  await addBillTo(house.houseId, {
    name: "Electricity",
    amount: 84000,
    category: "bills",
    payerId: house.adultId,
    frequency: "bimonthly",
    firstDueOn: `${thisMonth()}-01`,
    isFixed: false,
    spreadSide: "before",
  });
  const lastMonth = addMonths(thisMonth(), -1);
  await signInTo(page, newcomer, `/money?month=${lastMonth}`, "/money");
  await hydrated(page);
  await expect(monthRows(page, "Electricity")).toContainText("₪420.00");
  await expect(monthRows(page, "Electricity")).toContainText(text.estimate);

  await waitingCard(page).getByRole("link", { name: text.enterAmount }).click();
  await page.waitForURL(/\/money\/bills\/.+\/\d{4}-\d{2}$/);
  await hydrated(page);
  await page.getByLabel(text.realAmount).fill("900");
  await page.getByRole("button", { name: text.enterAmount }).click();
  await expect(page.getByText(text.confirmed, { exact: true })).toBeVisible();
  // The toast shows just before the app moves on to the bill: let it arrive first.
  await page.waitForURL(/\/money\/bills\/[^/]+$/);

  await page.goto(`/money?month=${lastMonth}`);
  await expect(monthRows(page, "Electricity")).toContainText("₪450.00");
  await expect(monthRows(page, "Electricity")).not.toContainText(text.estimate);
  // The next payment's estimate follows the real bill: ₪450.00 a month.
  await page.goto("/money");
  await expect(monthRows(page, "Electricity")).toContainText("₪450.00");
  await expect(monthRows(page, "Electricity")).toContainText(text.estimate);
});

test("003 AC-3.4 a spread bill's months add up to the bill", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const billId = await addBillTo(house.houseId, {
    name: "Water",
    amount: 18000,
    category: "bills",
    payerId: house.adultId,
    frequency: "bimonthly",
    firstDueOn: `${thisMonth()}-01`,
    isFixed: false,
    spreadSide: "before",
  });
  await signInTo(page, newcomer, `/money/bills/${billId}/${thisMonth()}`);
  await hydrated(page);
  await page.getByLabel(text.realAmount).fill("900.01");
  await page.getByRole("button", { name: text.enterAmount }).click();
  await expect(page.getByText(text.confirmed, { exact: true })).toBeVisible();
  await page.waitForURL((url) => url.pathname === `/money/bills/${billId}`);
  // The agora that doesn't split goes to the first month.
  await page.goto(`/money?month=${addMonths(thisMonth(), -2)}`);
  await expect(monthRows(page, "Water")).toContainText("₪450.01");
  await page.goto(`/money?month=${addMonths(thisMonth(), -1)}`);
  await expect(monthRows(page, "Water")).toContainText("₪450.00");
});
