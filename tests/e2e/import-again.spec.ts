import type { Page, TestInfo } from "@playwright/test";

import { deleteCategory, expect, moneyIn, test, type E2eNewcomer } from "./fixtures";
import { axeViolations } from "./gallery-checks";
import {
  addSheet,
  answerNames,
  chooseFile,
  chooseMonthAndTab,
  done,
  expectFitsNarrowPhone,
  goOn,
  importButton,
  messagesOf,
  moneyHouse,
  oldName,
  toNames,
  toPreview,
} from "./import-world";

// Spec 015, T012: the next month is quicker. Made-up spreadsheets and the fake Google.

/** January is imported, and "Import another month" is tapped. */
async function januaryThenAnother(
  page: Page,
  testInfo: TestInfo,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
) {
  const house = await moneyHouse(testInfo, admin, adult);
  const sheet = await addSheet(page);
  await toNames(page, testInfo, admin, { sheet, month: "2026-01", tab: "January 2026" });
  await answerNames(page, testInfo);
  await page.getByRole("checkbox", { name: "משכורת דנה" }).click();
  await toPreview(page, testInfo);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page
    .getByRole("button", { name: messagesOf(testInfo).import.anotherMonth, exact: true })
    .click();
  return { house, sheet };
}

test("015 AC-6.1 a table with the same titles is filled in and can be changed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  const house = await moneyHouse(testInfo, newcomer, outsider);
  const sheet = await addSheet(page);
  await toNames(page, testInfo, newcomer, { sheet, month: "2026-01", tab: "January 2026" });
  // The first time, the income table isn't imported.
  await page.goBack();
  const income = page.getByRole("region").filter({ hasText: "סיכום" }).last();
  await income.getByText(t.kinds.skip, { exact: true }).click();
  await goOn(page, testInfo);
  await answerNames(page, testInfo);
  await toPreview(page, testInfo);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  await page.getByRole("button", { name: t.anotherMonth, exact: true }).click();

  await chooseMonthAndTab(page, testInfo, "2026-02", "February 2026");
  await expect(page.getByText(t.rememberedTable, { exact: true })).toHaveCount(3);
  await expect(income.getByRole("radio", { name: t.kinds.skip })).toBeChecked();
  expect(await axeViolations(page)).toEqual([]);
  await expectFitsNarrowPhone(page);
  // It can be changed.
  await income.getByText(t.kinds.income, { exact: true }).click();
  await expect(page.getByText(t.rememberedTable, { exact: true })).toHaveCount(2);
  await expect(income.getByRole("radio", { name: t.kinds.income })).toBeChecked();
  expect((await moneyIn(house.houseId, "2026-02")).expenses).toEqual([]);
});

test("015 AC-6.2 only a new name needs an answer", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo);
  const { house } = await januaryThenAnother(page, testInfo, newcomer, outsider);
  await chooseMonthAndTab(page, testInfo, "2026-02", "February 2026");
  await goOn(page, testInfo);
  // Everything from January is filled in, the salary too: only the pets are new.
  await expect(oldName(page, "חיות מחמד")).toHaveValue("");
  await expect(oldName(page, "סופר/פארם")).not.toHaveValue("");
  await expect(page.getByRole("checkbox", { name: "משכורת דנה" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "משכורת עומר" })).not.toBeChecked();
  expect(await axeViolations(page)).toEqual([]);
  await oldName(page, "חיות מחמד").selectOption({ label: t.financeCategories.leisure });
  await toPreview(page, testInfo);
  await importButton(page).click();
  await expect(done(page)).toBeVisible();
  const february = await moneyIn(house.houseId, "2026-02");
  expect(february.expenses).toHaveLength(6);
  expect(february.incomes).toMatchObject([{ amount: 910000, memberId: house.adminId }]);
});

test("015 AC-6.2 a name whose category was deleted since is matched again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const { house } = await januaryThenAnother(page, testInfo, newcomer, outsider);
  await chooseMonthAndTab(page, testInfo, "2026-02", "February 2026");
  // Meanwhile, somebody deletes the category January's groceries went to.
  await deleteCategory(house.houseId, "supermarket");
  await goOn(page, testInfo);
  await expect(oldName(page, "סופר/פארם")).toHaveValue("");
  await expect(oldName(page, "תקשורת")).not.toHaveValue("");
});

test("015 AC-6.3 another month is imported from the same spreadsheet without choosing it again", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  const { sheet } = await januaryThenAnother(page, testInfo, newcomer, outsider);
  // No month and no tab is chosen, and January says it's already there.
  await expect(page.getByLabel(t.month, { exact: true })).toHaveValue("");
  await expect(page.getByLabel(t.year, { exact: true })).toHaveValue("");
  await expect(page.getByLabel(t.tab, { exact: true })).toHaveValue("");
  await expect(page.getByText(sheet.title)).toBeVisible();
  await page.getByLabel(t.year, { exact: true }).selectOption("2026");
  await page.getByLabel(t.month, { exact: true }).selectOption("1");
  await expect(page.getByText(t.importedBefore.split("{")[0]!)).toBeVisible();

  // After the access ended, the same spreadsheet can be chosen again.
  await page.context().clearCookies({ name: /import/ });
  await page.getByLabel(t.tab, { exact: true }).selectOption({ label: "February 2026" });
  await goOn(page, testInfo);
  await expect(page.getByText(t.problems.ended)).toBeVisible();
  page.on("dialog", (dialog) => void dialog.accept());
  await chooseFile(page, t.chooseAgain, sheet);
  await chooseMonthAndTab(page, testInfo, "2026-02", "February 2026");
  await expect(page.getByText(t.rememberedTable, { exact: true })).toHaveCount(3);
});
