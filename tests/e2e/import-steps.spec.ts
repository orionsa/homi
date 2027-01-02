import type { Page } from "@playwright/test";

import { FIRST_MONTH, tabOf } from "../fakes/old-sheets";
import { expect, test } from "./fixtures";
import { axeViolations } from "./gallery-checks";
import {
  addSheet,
  chooseMonthAndTab,
  expectFitsNarrowPhone,
  goBack,
  goOn,
  messagesOf,
  moneyHouse,
  startImport,
} from "./import-world";

// Spec 015: the import's steps up to the matching, with made-up spreadsheets
// and the fake Google (tests/e2e/import-world.ts).

const tableCard = (page: Page, number: number, columns: RegExp) =>
  page.getByRole("region", { name: columns }).nth(number);

test("015 AC-1.5 the month starts empty, and only months that are over can be chosen", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  // Its tabs are called "January 2026" and "February 2026"; nothing is taken from that.
  await startImport(page, testInfo, newcomer, await addSheet(page));
  const [month, year, tab] = [t.month, t.year, t.tab].map((label) =>
    page.getByLabel(label, { exact: true }),
  );
  for (const field of [month!, year!, tab!]) await expect(field).toHaveValue("");
  await expect(page.getByText(t.noMonth)).toBeVisible();

  await goOn(page, testInfo);
  await expect(page.getByText(t.monthAndTabNeeded)).toBeVisible();
  await expect(page.getByRole("heading", { name: t.tabTitle })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await expectFitsNarrowPhone(page);

  // This year has only the months that are over, and ten years back is the end.
  const now = new Date();
  const years = await year!.locator("option").allTextContents();
  const over = now.getUTCMonth();
  expect(years[1]).toBe(String(over === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear()));
  expect(years.length - 1).toBeLessThanOrEqual(11);
  await year!.selectOption(years[1]!);
  await expect(month!.locator("option")).toHaveCount(1 + (over === 0 ? 12 : over));

  await chooseMonthAndTab(page, testInfo, "2026-01", "January 2026");
  await expect(page.getByText(/2026/).first()).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await expectFitsNarrowPhone(page);
});

test("015 AC-1.2 the adult chooses one tab, and a single tab is already chosen", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  await startImport(
    page,
    testInfo,
    newcomer,
    await addSheet(page, {
      "Only one": tabOf([
        ["Date", "Category", "Amount"],
        [1, "Home", 5],
      ]),
    }),
  );
  await expect(page.getByLabel(t.tab, { exact: true }).locator("option:checked")).toHaveText(
    "Only one",
  );
  await chooseMonthAndTab(page, testInfo, "2026-01");
  await expect(tableCard(page, 0, /A.*C/)).toBeVisible();
});

test("015 AC-1.3 each table is shown and can be corrected", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  await startImport(page, testInfo, newcomer, await addSheet(page));
  await chooseMonthAndTab(page, testInfo, "2026-01", "January 2026");

  const first = tableCard(page, 0, /A.*D/);
  const second = tableCard(page, 0, /F.*J/);
  const third = tableCard(page, 0, /L.*M/);
  await expect(first.getByLabel(t.kinds.expenses, { exact: true })).toBeChecked();
  await expect(second.getByLabel(t.kinds.expenses, { exact: true })).toBeChecked();
  await expect(third.getByLabel(t.kinds.income, { exact: true })).toBeChecked();
  // Its columns, with what's in them; not the total.
  await expect(first.getByTestId("import-columns")).toContainText("שכירות");
  await expect(first.getByTestId("import-columns")).not.toContainText("2,380");

  // The first column isn't part of it: its name and its letters change.
  await first.getByRole("button", { name: t.correctTable }).click();
  await first.getByLabel(t.firstColumn).selectOption("1");
  const corrected = tableCard(page, 0, /B.*D/);
  await expect(corrected).toBeVisible();
  await expect(corrected.getByTestId("import-columns")).not.toContainText("דיור");

  // And it stays corrected after going back and forth (AC-3.5), also with the browser's Back.
  await page.goBack();
  await expect(page.getByLabel(t.month, { exact: true })).toHaveValue("1");
  await goOn(page, testInfo);
  await expect(tableCard(page, 0, /B.*D/)).toBeVisible();
});

test("015 AC-1.4 the amount and category are needed, the rest is optional", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  await startImport(page, testInfo, newcomer, await addSheet(page));
  await chooseMonthAndTab(page, testInfo, "2026-01", "January 2026");
  const table = tableCard(page, 0, /F.*J/);
  // Suggested from the titles.
  for (const [role, title] of [
    [t.roles.amount, "סכום"],
    [t.roles.category, "קטגוריה"],
    [t.roles.date, "תאריך"],
    [t.roles.description, "פירוט"],
    [t.roles.must, "נחיצות"],
  ] as const) {
    await expect(table.getByLabel(role, { exact: true }).locator("option:checked")).toContainText(
      title,
    );
  }
  await table.getByLabel(t.roles.amount, { exact: true }).selectOption("");
  await table.getByLabel(t.roles.date, { exact: true }).selectOption("");
  await goOn(page, testInfo);
  await expect(page.getByText(t.columnsNeeded)).toBeVisible();
  await expect(table.getByText(t.columnNeeded)).toHaveCount(1);
  await table.getByLabel(t.roles.amount, { exact: true }).selectOption("4");
  await expect(page.getByText(t.columnsNeeded)).toHaveCount(0);
  // The category column can be the description too.
  await table.getByLabel(t.roles.description, { exact: true }).selectOption("1");
  await expect(table.getByText(t.columnNeeded)).toHaveCount(0);
});

test("015 AC-3.5 going back keeps the answers, and leaving asks first", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  await startImport(page, testInfo, newcomer, await addSheet(page));
  await chooseMonthAndTab(page, testInfo, "2026-01", "January 2026");
  await tableCard(page, 0, /L.*M/).getByText(t.kinds.skip, { exact: true }).click();
  await goBack(page, testInfo);

  // Another tab would lose that, so it asks; keeping the tab keeps the answer.
  const tab = page.getByLabel(t.tab, { exact: true });
  await tab.selectOption({ label: "February 2026" });
  await expect(page.getByRole("alertdialog", { name: t.otherTabTitle })).toBeVisible();
  await page.getByRole("button", { name: t.cancel, exact: true }).click();
  await expect(tab.locator("option:checked")).toHaveText("January 2026");
  await goOn(page, testInfo);
  await expect(tableCard(page, 0, /L.*M/).getByLabel(t.kinds.skip, { exact: true })).toBeChecked();

  // Leaving asks first, and then the access to the spreadsheet is over.
  await page.getByRole("button", { name: t.leave, exact: true }).click();
  await page.getByRole("button", { name: t.stay, exact: true }).click();
  await expect(page.getByRole("heading", { name: t.tablesTitle })).toBeVisible();
  // So does a link to another screen.
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("link", { name: messagesOf(testInfo).money.back, exact: true }).click();
  await expect(page.getByRole("heading", { name: t.tablesTitle })).toBeVisible();
  await page.getByRole("button", { name: t.leave, exact: true }).click();
  await page.getByRole("button", { name: t.leaveConfirm, exact: true }).click();
  await page.waitForURL("**/money/import");
  await page.goto("/money/import/new");
  await page.waitForURL("**/money/import?connect=again");
});

test("a tab with nothing to read says so", async ({ page, newcomer, outsider }, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  await startImport(
    page,
    testInfo,
    newcomer,
    await addSheet(page, { Empty: tabOf([]), Full: FIRST_MONTH }),
  );
  await chooseMonthAndTab(page, testInfo, "2026-01", "Empty");
  await expect(page.getByText(t.noTables)).toBeVisible();
});
