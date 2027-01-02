import type { Page, TestInfo } from "@playwright/test";

import { PROBLEMS, tabOf } from "../fakes/old-sheets";
import { addExpenseTo, expect, test, type E2eNewcomer } from "./fixtures";
import { axeViolations } from "./gallery-checks";
import {
  addSheet,
  decideRow,
  expectFitsNarrowPhone,
  goBack,
  goOn,
  messagesOf,
  moneyHouse,
  oldName,
  toNames,
  unsureRow,
} from "./import-world";

// Spec 015, User Story 3: the rows Homi isn't sure about, each decided by the
// adult, with a made-up spreadsheet that has one of every kind.

/** One ₪45 expense is already in Homi; then the import goes as far as the review. */
async function toReview(
  page: Page,
  testInfo: TestInfo,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
): Promise<void> {
  const t = messagesOf(testInfo);
  const house = await moneyHouse(testInfo, admin, adult);
  await addExpenseTo(house.houseId, {
    ...{ paidBy: house.adultId, category: "supermarket", amount: 4500, paidOn: "2026-04-02" },
  });
  await toNames(page, testInfo, admin, {
    sheet: await addSheet(page, { Old: PROBLEMS }),
    month: "2026-04",
  });
  await oldName(page, "Groceries").selectOption({ label: t.financeCategories.supermarket });
  await oldName(page, t.import.noCategory).selectOption({ label: t.financeCategories.other });
  await oldName(page, "Home").selectOption({ label: t.financeCategories.home_maintenance });
  await oldName(page, "Old loan").selectOption({ label: t.import.dontImport });
  await goOn(page, testInfo);
  await expect(page.getByRole("heading", { name: t.import.reviewTitle })).toBeVisible();
}

test("015 AC-3.9 unsure rows are grouped by reason", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await toReview(page, testInfo, newcomer, outsider);
  for (const [reason, rows] of [
    ["unreadable-amount", [4, 12]],
    ["negative", [5]],
    ["currency", [6]],
    ["impossible-day", [7]],
    ["other-month", [8]],
    ["lone", [9]],
    ["repeat", [14]],
  ] as const) {
    const group = page.getByRole("region", { name: t.reasons[reason].title });
    await expect(group.getByRole("radiogroup").or(group.getByRole("group"))).toHaveCount(
      rows.length,
    );
    for (const number of rows) {
      await expect(group.getByText(new RegExp(`(Row|שורה) ${number},`))).toBeVisible();
    }
  }
  // With what the sheet says, and no decision yet.
  await expect(unsureRow(page, 6)).toContainText("$30.00");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  await expectFitsNarrowPhone(page);
});

test("015 AC-3.9 with no unsure rows the review is skipped", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await moneyHouse(testInfo, newcomer, outsider);
  await toNames(page, testInfo, newcomer, {
    sheet: await addSheet(page, {
      Clean: tabOf([
        ["Date", "Category", "Amount"],
        [3, "Car", 50],
      ]),
    }),
  });
  await goOn(page, testInfo);
  await expect(page.getByRole("heading", { name: t.previewTitle })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: t.matchTitle })).toBeVisible();
});

test("015 AC-3.7 a likely repeat comes up as Already in Homi?", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await toReview(page, testInfo, newcomer, outsider);
  const group = page.getByRole("region", { name: t.reasons.repeat.title });
  await expect(group).toContainText("Already in Homi");
  await expect(group.getByText(t.asItIs, { exact: true })).toBeVisible();
});

test("015 AC-3.10 a row is imported, corrected or left out, one by one or as a group, and none is skipped", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await toReview(page, testInfo, newcomer, outsider);
  // Without a valid amount or day a row can't be imported as it is, and nor can its group.
  for (const number of [4, 5, 6, 7]) {
    await expect(unsureRow(page, number).getByText(t.asItIs, { exact: true })).toHaveCount(0);
  }
  const unreadable = page.getByRole("region", { name: t.reasons["unreadable-amount"].title });
  await expect(unreadable.getByRole("button")).toHaveCount(1);
  await unreadable.getByRole("button").click();
  for (const number of [4, 12]) {
    await expect(unsureRow(page, number).getByLabel(t.leaveOut, { exact: true })).toBeChecked();
  }

  await decideRow(page, testInfo, 5, "leaveOut");
  await decideRow(page, testInfo, 8, "asItIs");
  await decideRow(page, testInfo, 9, "leaveOut");
  await decideRow(page, testInfo, 14, "leaveOut");

  // The correction: closing the editor decides nothing.
  const editor = page.getByRole("dialog");
  await decideRow(page, testInfo, 6, "correct");
  await expect(editor).toContainText("$30.00");
  await expect(editor).toContainText(t.sheetStays);
  expect(await axeViolations(page)).toEqual([]);
  await editor.getByRole("button", { name: t.close, exact: true }).click();
  await expect(unsureRow(page, 6).getByRole("radio", { checked: true })).toHaveCount(0);

  // Two rows wait, so it doesn't go on.
  await goOn(page, testInfo);
  await expect(page.getByText(t.chooseThis)).toHaveCount(2);
  await expect(page.getByRole("heading", { name: t.reviewTitle })).toBeVisible();

  await decideRow(page, testInfo, 6, "correct");
  await editor.getByRole("button", { name: t.saveCorrection }).click();
  await expect(editor).toBeVisible();
  await editor.getByLabel(t.roles.amount, { exact: true }).fill("110");
  await editor.getByRole("button", { name: t.saveCorrection }).click();
  await expect(editor).toHaveCount(0);
  await expect(unsureRow(page, 6)).toContainText("₪110.00");
  await decideRow(page, testInfo, 7, "correct");
  await editor.getByLabel(t.day).selectOption("30");
  await editor.getByRole("button", { name: t.saveCorrection }).click();
  await expect(page.getByText(t.chooseThis)).toHaveCount(0);

  // Going back to the names and on again keeps every decision (AC-3.5).
  await goBack(page, testInfo);
  await goOn(page, testInfo);
  await expect(unsureRow(page, 6)).toContainText("₪110.00");
  await goOn(page, testInfo);
  await expect(page.getByRole("heading", { name: t.previewTitle })).toBeVisible();
});

test("015 AC-3.5 another month asks first, because the decisions would be lost", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const t = messagesOf(testInfo).import;
  await toReview(page, testInfo, newcomer, outsider);
  await decideRow(page, testInfo, 5, "leaveOut");
  for (let step = 0; step < 3; step += 1) await goBack(page, testInfo);
  const month = page.getByLabel(t.month, { exact: true });
  await month.selectOption("3");
  const asks = page.getByRole("alertdialog", { name: t.otherMonthTitle });
  await asks.getByRole("button", { name: t.cancel, exact: true }).click();
  await expect(month).toHaveValue("4");
  await month.selectOption("3");
  await asks.getByRole("button", { name: t.changeAnyway, exact: true }).click();
  await expect(month).toHaveValue("3");
});
