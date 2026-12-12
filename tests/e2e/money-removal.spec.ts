import type { TestInfo } from "@playwright/test";

import { addBillTo, addDefaultCategories, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { addMonths, thisMonth } from "./money-dates";

// Spec 003, T017 (AC-4.8): when a bill's payer is removed from the house,
// the bill keeps counting and waits on "Choose a new payer" until an adult
// picks one "from now on".

const TEXT = {
  he: {
    remove: "הסרה מהבית",
    removeConfirm: "הסרה",
    needPayer: "צריך לבחור מי משלם/ת",
    choose: "בחירת משלם/ת",
    payment: "תשלום",
    paidBy: "מי שילם/ה",
    fromNow: "מעכשיו והלאה",
    changeSave: "שמירת השינויים",
    changed: "התשלום הקבוע שונה",
  },
  en: {
    remove: "Remove from the house",
    removeConfirm: "Remove",
    needPayer: "Choose a new payer",
    choose: "Choose a payer",
    payment: "Payment",
    paidBy: "Paid by",
    fromNow: "From now on",
    changeSave: "Save changes",
    changed: "Bill changed",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

test("003 AC-4.8 bills of a removed payer wait on Choose a new payer until one is picked", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Payer house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const billId = await addBillTo(house.houseId, {
    name: "Phone",
    amount: 5000,
    category: "bills",
    payerId: house.adultId,
    frequency: "monthly",
    firstDueOn: `${addMonths(thisMonth(), 1)}-01`,
    isFixed: true,
  });

  // The admin removes the adult who pays the bill.
  await signInTo(page, newcomer, `/members/${house.adultId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.remove }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.removeConfirm }).click();
  await page.waitForURL((url) => url.pathname === "/members");

  await page.goto("/");
  const card = page.locator("section[aria-labelledby=need-payer]");
  await expect(card.getByRole("heading", { name: text.needPayer })).toBeVisible();
  await expect(card).toContainText("Phone");
  await expect(card).toContainText(house.adultName);
  await card.getByRole("link", { name: text.choose }).click();
  await page.waitForURL((url) => url.pathname === `/money/bills/${billId}`);
  await hydrated(page);

  const change = page.locator("section[aria-labelledby=change-bill]");
  await change.getByLabel(text.paidBy).selectOption({ label: house.adminName });
  await change.getByRole("radio", { name: text.fromNow }).locator("..").click();
  await change.getByRole("button", { name: text.changeSave }).click();
  await expect(page.getByText(text.changed, { exact: true })).toBeVisible();
  await page.goto("/money");
  await expect(page.locator("section[aria-labelledby=need-payer]")).toHaveCount(0);
});
