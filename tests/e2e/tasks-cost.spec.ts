import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addTaskTo,
  expect,
  hideCategory,
  houseOfTwo,
  taskExpensesOf,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { todayInIsrael } from "./money-dates";

// Spec 007, T014: "Did this cost anything?" after marking a task done, money's
// form prefilled from the task, and the links between the expense and the
// task, on both phone profiles, in Hebrew and English. Each test has a house
// of its own with the default money categories: `newcomer` is its admin and
// `outsider` its adult.

const TEXT = {
  he: {
    markDone: "סימון כבוצעה",
    question: "זה עלה משהו?",
    yes: "כן",
    no: "לא",
    amount: "סכום",
    save: "שמירה",
    date: "תאריך",
    paidBy: "מי שילם/ה",
    description: "תיאור",
    homeMaintenance: "תחזוקת הבית",
    housing: "דיור",
    added: "ההוצאה נוספה",
    fromTask: "ממשימה",
    expenses: "הוצאות",
  },
  en: {
    markDone: "Mark done",
    question: "Did this cost anything?",
    yes: "Yes",
    no: "No",
    amount: "Amount",
    save: "Save",
    date: "Date",
    paidBy: "Paid by",
    description: "Description",
    homeMaintenance: "Home maintenance",
    housing: "Housing",
    added: "Expense added",
    fromTask: "From a task",
    expenses: "Expenses",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function moneyHouse(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  const house = await houseOfTwo("Task cost house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  return house;
}

/** The question after "Mark done". */
const costDialog = (page: Page, text: (typeof TEXT)["en"]) =>
  page.getByRole("alertdialog", { name: text.question });

/** Opens the task, marks it done and waits for the question. */
async function markDone(page: Page, text: (typeof TEXT)["en"]) {
  await page.getByRole("button", { name: text.markDone }).click();
  await expect(costDialog(page, text)).toBeVisible();
}

test("007 AC-8.1 marking done asks, and no creates nothing", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const taskId = await addTaskTo(house.houseId, {
    title: "Water the plants",
    status: "accepted",
    assigneeId: house.adminId,
  });
  await signInTo(page, newcomer, `/tasks/${taskId}`);
  await hydrated(page);

  await markDone(page, text);
  await expect(costDialog(page, text).getByRole("button", { name: text.yes })).toBeVisible();
  // One tap on "No" closes it; the task is done and has no expenses.
  await costDialog(page, text).getByRole("button", { name: text.no }).click();
  await expect(costDialog(page, text)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
  await expect(page.getByRole("heading", { name: text.expenses })).toHaveCount(0);
  expect(await taskExpensesOf(taskId)).toEqual([]);
});

test("007 AC-8.2 yes opens money's form prefilled", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  // Assigned to the adult; the admin marks it done: the adult is the payer.
  const assigned = await addTaskTo(house.houseId, {
    title: "Fix the sink",
    status: "accepted",
    assigneeId: house.adultId,
  });
  await signInTo(page, newcomer, `/tasks/${assigned}`);
  await hydrated(page);

  await markDone(page, text);
  await costDialog(page, text).getByRole("button", { name: text.yes }).click();
  await page.waitForURL(/\/money\/expenses\/new\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get("task")).toBe(assigned);
  expect(url.searchParams.get("back")).toBe(`/tasks/${assigned}`);
  await hydrated(page);
  await expect(page.getByLabel(text.amount)).toBeFocused();
  await expect(page.getByRole("radio", { name: text.homeMaintenance })).toBeChecked();
  await expect(page.getByLabel(text.description)).toHaveValue("Fix the sink");
  await expect(page.getByLabel(text.paidBy)).toHaveValue(house.adultId);
  await expect(page.getByLabel(text.date)).toHaveValue(todayInIsrael());
  // Every field can still be changed.
  await page.getByLabel(text.description).fill("Fix the kitchen sink");
  await expect(page.getByLabel(text.description)).toHaveValue("Fix the kitchen sink");

  // Leaving without saving creates nothing.
  await page.goto(`/tasks/${assigned}`);
  expect(await taskExpensesOf(assigned)).toEqual([]);

  // An open task, with Home maintenance hidden: the person marking it done
  // pays, in the house's first visible category.
  await hideCategory(house.houseId, "home_maintenance");
  const open = await addTaskTo(house.houseId, { title: "Change the bulb" });
  await page.goto(`/tasks/${open}`);
  await hydrated(page);
  await markDone(page, text);
  await costDialog(page, text).getByRole("button", { name: text.yes }).click();
  await page.waitForURL(/\/money\/expenses\/new\?/);
  await hydrated(page);
  await expect(page.getByRole("radio", { name: text.housing })).toBeChecked();
  await expect(page.getByRole("radio", { name: text.homeMaintenance })).toHaveCount(0);
  await expect(page.getByLabel(text.paidBy)).toHaveValue(house.adminId);

  // A task id that isn't the house's is ignored: an empty new expense.
  await page.goto(`/money/expenses/new?task=00000000-0000-4000-8000-000000000000`);
  await hydrated(page);
  // The description is always shown now (owner, 2026-12-19): it's empty.
  await expect(page.getByLabel(text.description)).toHaveValue("");
  await expect(page.getByRole("radio", { name: text.housing })).not.toBeChecked();
});

test("007 AC-8.3 the saved expense links to the task and back", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await moneyHouse(newcomer, outsider, testInfo);
  const taskId = await addTaskTo(house.houseId, {
    title: "Fix the sink",
    status: "accepted",
    assigneeId: house.adminId,
  });
  await signInTo(page, newcomer, `/tasks/${taskId}`);
  await hydrated(page);

  await markDone(page, text);
  await costDialog(page, text).getByRole("button", { name: text.yes }).click();
  await page.waitForURL(/\/money\/expenses\/new\?/);
  await hydrated(page);
  await page.getByLabel(text.amount).fill("45");
  await page.getByRole("button", { name: text.save, exact: true }).click();

  // Back on the task, which shows its expense.
  await page.waitForURL(new RegExp(`/tasks/${taskId}$`));
  await expect(page.getByText(text.added, { exact: true })).toBeVisible();
  const expenses = page.getByRole("region", { name: text.expenses });
  await expect(expenses).toContainText("45.00");
  expect(await taskExpensesOf(taskId)).toEqual([
    {
      id: expect.any(String),
      amount: 4500,
      paidBy: house.adminId,
      categoryKey: "home_maintenance",
      description: "Fix the sink",
    },
  ]);

  // In money: "from a task", linking back to the task.
  await expenses.getByRole("link").click();
  await page.waitForURL(/\/money\/expenses\/[0-9a-f-]+$/);
  await page.getByRole("link", { name: text.fromTask }).click();
  await page.waitForURL(new RegExp(`/tasks/${taskId}$`));
});
