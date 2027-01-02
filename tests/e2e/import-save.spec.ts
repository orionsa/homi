import type { Locator, Page, TestInfo } from "@playwright/test";

import { LONG_TEXT, shekels, tabOf } from "../fakes/old-sheets";
import { deleteCategory, expect, moneyIn, test, type E2eHouse, type E2eNewcomer } from "./fixtures";
import { axeViolations } from "./gallery-checks";
import {
  addSheet,
  answerNames,
  chooseMonthAndTab,
  changeSheet,
  done,
  expectFitsNarrowPhone,
  goOn,
  importButton,
  inGoogle,
  messagesOf,
  moneyHouse,
  oldName,
  startImport,
  toNames,
  toPreview,
  type Sheet,
} from "./import-world";

// Spec 015: the preview and Import, with made-up spreadsheets and the fake Google.

const JANUARY = "2026-01";

/** The first month of the made-up sheet, answered as far as the preview, with one new category. */
async function januaryPreview(
  page: Page,
  testInfo: TestInfo,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
): Promise<{ house: E2eHouse; sheet: Sheet }> {
  const t = messagesOf(testInfo);
  const house = await moneyHouse(testInfo, admin, adult);
  const sheet = await addSheet(page);
  await toNames(page, testInfo, admin, { sheet, month: JANUARY, tab: "January 2026" });
  await answerNames(page, testInfo);
  await oldName(page, "תקשורת").selectOption({ label: t.import.newCategory });
  await page.getByLabel(t.import.newCategoryName).fill("Internet and TV");
  await page.getByRole("checkbox", { name: "משכורת דנה" }).click();
  await toPreview(page, testInfo);
  return { house, sheet };
}

/** One clean expenses table, answered as far as the preview. */
async function tablePreview(
  page: Page,
  testInfo: TestInfo,
  [admin, adult]: [E2eNewcomer, E2eNewcomer],
  rows: Parameters<typeof tabOf>[0],
): Promise<E2eHouse> {
  const house = await moneyHouse(testInfo, admin, adult);
  const sheet = await addSheet(page, {
    Month: tabOf([["Date", "Category", "Details", "Amount"], ...rows]),
  });
  await toNames(page, testInfo, admin, { sheet, month: JANUARY });
  await toPreview(page, testInfo);
  return house;
}

const list = (page: Page, which: "expenses" | "incomes" | "left-out"): Locator =>
  page.getByTestId(`import-${which}`);

test("015 AC-3.1 the preview shows the month and every row, and nothing is saved", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  const { house } = await januaryPreview(page, testInfo, newcomer, outsider);
  for (const total of ["₪3,167.83", "₪9,000.00", "₪5,832.17"]) {
    await expect(page.getByText(total, { exact: true }).first()).toBeVisible();
  }
  await expect(list(page, "expenses").getByRole("listitem")).toHaveCount(10);
  await expect(list(page, "incomes").getByRole("listitem")).toHaveCount(1);
  const reason = (why: "total" | "not-ticked") => new RegExp(`· ${t.outReasons[why]}$`);
  // What isn't imported, with its reason: the two totals, and three lines that weren't ticked.
  const out = list(page, "left-out");
  await expect(out.getByRole("listitem")).toHaveCount(5);
  await expect(out.getByText(reason("not-ticked"))).toHaveCount(2);
  await expect(out.getByText(reason("total"))).toHaveCount(3);
  expect(await moneyIn(house.houseId, JANUARY)).toEqual({
    expenses: [],
    incomes: [],
    newCategories: [],
  });
  expect(await axeViolations(page)).toEqual([]);
  await expectFitsNarrowPhone(page);
});

test("015 AC-1.9 Import saves every included row, and a failure saves none", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo);
  const { house } = await januaryPreview(page, testInfo, newcomer, outsider);
  // Somebody deletes a category meanwhile: nothing is saved, and its name needs a new answer.
  await deleteCategory(house.houseId, "car");
  await importButton(page).click();
  await expect(page.getByRole("heading", { name: t.import.matchTitle })).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: t.financeCategories.car }).first(),
  ).toBeVisible();
  expect((await moneyIn(house.houseId, JANUARY)).expenses).toEqual([]);

  // The other answers stayed.
  await expect(oldName(page, "דלק/רכב")).toHaveValue("");
  await oldName(page, "דלק/רכב").selectOption({ label: t.financeCategories.leisure });
  await toPreview(page, testInfo);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  const saved = await moneyIn(house.houseId, JANUARY);
  expect(saved.expenses.map(({ amount }) => amount).sort((a, b) => a - b)).toEqual([
    ...[4200, 5000, 8033, 9500, 10000, 12000, 15000, 22000, 31050, 200000],
  ]);
  expect(saved.expenses.every(({ paidBy }) => paidBy === house.adminId)).toBe(true);
  expect(saved.expenses.find(({ amount }) => amount === 9500)).toMatchObject({
    day: 14,
    description: "פיצה",
  });
  expect(saved.incomes).toMatchObject([{ amount: 900000, memberId: house.adminId }]);
  expect(saved.newCategories).toEqual(["Internet and TV"]);

  // "Finish" goes to the month.
  await page.getByRole("button", { name: t.import.finish, exact: true }).click();
  await page.waitForURL(`**/money?month=${JANUARY}`);
  await expect(page.getByText("₪3,167.83").first()).toBeVisible();
});

test("015 AC-1.9 with a lost connection, trying again can't import twice", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  const house = await tablePreview(page, testInfo, [newcomer, outsider], [[3, "Car", "Fuel", 50]]);
  // The first answer gets lost after the server has done its work.
  let lost = 0;
  await page.route("**/money/import/new**", async (route) => {
    if (route.request().method() !== "POST" || lost > 0) return route.continue();
    lost += 1;
    await route.fetch();
    await route.abort();
  });
  await importButton(page).click();
  await expect(page.getByRole("heading", { name: t.noAnswerTitle })).toBeVisible();
  // Nothing can be changed now.
  await expect(list(page, "expenses")).toHaveCount(0);
  await page.getByRole("button", { name: t.tryAgain, exact: true }).click();
  await expect(done(page)).toBeVisible();
  expect((await moneyIn(house.houseId, JANUARY)).expenses).toHaveLength(1);
});

test("015 AC-1.9 what was imported is said also when Google doesn't answer just then", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, sheet } = await januaryPreview(page, testInfo, newcomer, outsider);
  await inGoogle(page, { account: sheet.account, accountMode: "failing" });
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  // Nothing takes it away afterwards either.
  await page.waitForLoadState("networkidle");
  await expect(done(page)).toBeVisible();
  expect((await moneyIn(house.houseId, JANUARY)).expenses).toHaveLength(10);
});

test("015 AC-1.3 a table split off another one is imported as its own", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  const house = await moneyHouse(testInfo, newcomer, outsider);
  const sheet = await addSheet(page, {
    Month: tabOf([
      ["Date", "Category", "Amount", "Summary", "Amount"],
      [3, "Car", 50, "Salary", 900],
    ]),
  });
  await startImport(page, testInfo, newcomer, sheet);
  await chooseMonthAndTab(page, testInfo, JANUARY);
  await page.getByRole("button", { name: t.correctTable }).click();
  await page.getByLabel(t.lastColumn).selectOption("2");
  await expect(page.getByRole("button", { name: t.correctTable })).toHaveCount(2);
  const second = page.getByRole("region").filter({ hasText: "Summary" }).last();
  await second.getByText(t.kinds.income, { exact: true }).click();
  await second.getByLabel(t.roles.label).selectOption("0");
  await second.getByLabel(t.roles.amount, { exact: true }).selectOption("1");
  await goOn(page, testInfo);
  await page.getByRole("checkbox", { name: "Salary" }).click();
  await toPreview(page, testInfo);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  const saved = await moneyIn(house.houseId, JANUARY);
  expect(saved.expenses).toMatchObject([{ amount: 5000, day: 3 }]);
  expect(saved.incomes).toMatchObject([{ amount: 90000 }]);
});

test("015 AC-1.10 an imported expense is an ordinary one that says where it came from", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo);
  const { house } = await januaryPreview(page, testInfo, newcomer, outsider);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  const { expenses, incomes } = await moneyIn(house.houseId, JANUARY);
  await page.goto(`/money/expenses/${expenses[0]!.id}`);
  await expect(page.getByText(t.money.expense.source.import)).toBeVisible();
  await expect(page.getByRole("link", { name: t.money.refunds.add })).toBeVisible();
  await page.goto(`/money/income/entries/${incomes[0]!.id}`);
  await expect(page.getByText(t.money.income.sourceImport)).toBeVisible();
});

test("015 AC-4.3 the salary is in that month's income", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house } = await januaryPreview(page, testInfo, newcomer, outsider);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  await page.goto(`/money/income?month=${JANUARY}`);
  await expect(page.getByText("משכורת דנה").first()).toBeVisible();
  await expect(page.getByText("₪9,000.00").first()).toBeVisible();
  // It doesn't start a recurring income.
  expect((await moneyIn(house.houseId, "2026-02")).incomes).toEqual([]);
});

test("015 AC-2.5 leaving at the preview creates no category", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  const { house } = await januaryPreview(page, testInfo, newcomer, outsider);
  await page.getByRole("button", { name: t.leave, exact: true }).click();
  await page.getByRole("button", { name: t.leaveConfirm, exact: true }).click();
  await page.waitForURL("**/money/import");
  expect((await moneyIn(house.houseId, JANUARY)).newCategories).toEqual([]);
});

test("015 AC-3.11 any row can be corrected or left out", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo);
  const house = await tablePreview(
    page,
    testInfo,
    [newcomer, outsider],
    [
      [3, "Car", "Fuel", 50],
      [4, "Car", "Parking", 20],
      [5, "Health", "Vitamins", 30],
    ],
  );
  const editor = page.getByRole("dialog");
  await list(page, "expenses").getByRole("button", { name: /Fuel/ }).click();
  await editor.getByLabel(t.import.roles.amount, { exact: true }).fill("55.5");
  await editor.getByLabel(t.import.day).selectOption("31");
  await editor.getByRole("button", { name: t.import.saveCorrection }).click();
  await expect(list(page, "expenses").getByRole("button", { name: /Fuel/ })).toContainText(
    t.import.corrected,
  );

  await list(page, "expenses")
    .getByRole("button", { name: /Parking/ })
    .click();
  await editor.getByRole("button", { name: t.import.leaveOut, exact: true }).click();
  await list(page, "expenses")
    .getByRole("button", { name: /Vitamins/ })
    .click();
  await editor.getByRole("button", { name: t.import.leaveOut, exact: true }).click();
  const out = list(page, "left-out");
  await expect(out.getByText(t.import.outReasons["left-out"])).toHaveCount(2);
  // One of them comes back.
  await out.getByRole("listitem").filter({ hasText: "Vitamins" }).getByRole("button").click();
  await editor.getByRole("button", { name: t.import.saveCorrection }).click();
  await expect(out.getByRole("listitem").filter({ hasText: "Parking" })).toHaveCount(1);

  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  expect((await moneyIn(house.houseId, JANUARY)).expenses).toMatchObject([
    { amount: 3000, day: 5, description: "Vitamins" },
    { amount: 5550, day: 31, description: "Fuel" },
  ]);
});

test("015 AC-3.6 the preview says how many descriptions were shortened", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const house = await tablePreview(
    page,
    testInfo,
    [newcomer, outsider],
    [
      [3, "Car", LONG_TEXT, 50],
      [4, "Car", "Short", 60],
    ],
  );
  await expect(page.getByText(/^(One description is longer|תיאור אחד ארוך)/)).toBeVisible();
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  const [long] = (await moneyIn(house.houseId, JANUARY)).expenses;
  expect(long!.description!.length).toBeLessThanOrEqual(200);
  expect(LONG_TEXT.startsWith(long!.description!)).toBe(true);
});

test("015 AC-3.8 a different total is pointed out and doesn't stop the import", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await tablePreview(
    page,
    testInfo,
    [newcomer, outsider],
    [
      ["Total", null, null, 500],
      [3, "Car", "Fuel", 50],
    ],
  );
  const totals = page.getByRole("region", { name: t.totalsTitle });
  await expect(totals).toContainText("₪500.00");
  await expect(totals).toContainText("₪50.00");
  await expect(totals.getByText(t.totalsDiffer)).toBeVisible();
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
});

test("what's imported is what the preview showed, even when the sheet changes after it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house, sheet } = await januaryPreview(page, testInfo, newcomer, outsider);
  await changeSheet(page, sheet, {
    "January 2026": tabOf([
      ["Date", "Category", "Amount"],
      [1, "Car", 999],
    ]),
  });
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  const { expenses } = await moneyIn(house.houseId, JANUARY);
  expect(expenses).toHaveLength(10);
  expect(expenses.some(({ amount }) => amount === 99900)).toBe(false);
});

// SC-005.
test("500 rows are in the preview within 5 seconds", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const house = await moneyHouse(testInfo, newcomer, outsider);
  const rows = Array.from({ length: 500 }, (_, index) => [
    ...[(index % 31) + 1, "Car", `Row ${index}`, shekels(index + 1)],
  ]);
  await toNames(page, testInfo, newcomer, {
    sheet: await addSheet(page, {
      Month: tabOf([["Date", "Category", "Details", "Amount"], ...rows]),
    }),
    month: JANUARY,
  });
  const before = Date.now();
  await goOn(page, testInfo);
  await expect(list(page, "expenses").getByRole("listitem")).toHaveCount(500);
  expect(Date.now() - before).toBeLessThan(5_000);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  expect((await moneyIn(house.houseId, JANUARY)).expenses).toHaveLength(500);
});
