import type { TestInfo } from "@playwright/test";

import { addDefaultCategories, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 003, T023: the store field and store settings (AC-1.4, AC-7.6), on
// both phone profiles and in both languages.

const TEXT = {
  he: {
    amount: "סכום",
    supermarket: "סופר ופארם",
    moreDetails: "פרטים נוספים",
    store: "חנות",
    save: "שמירה",
    rename: "שינוי השם",
    renamed: "שם החנות שונה",
    name: "שם",
    hide: (name: string) => `הסתרת ${name}`,
    hidden: "מוסתרת",
  },
  en: {
    amount: "Amount",
    supermarket: "Supermarket and pharmacy",
    moreDetails: "More details",
    store: "Store",
    save: "Save",
    rename: "Rename",
    renamed: "Store renamed",
    name: "Name",
    hide: (name: string) => `Hide ${name}`,
    hidden: "Hidden",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

test("003 AC-1.4 more details sets a store; 003 AC-7.6 renaming and hiding a store", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Stores house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await signInTo(page, newcomer, "/money/expenses/new");
  await hydrated(page);
  await page.getByLabel(text.amount).fill("80");
  await page.getByRole("radio", { name: text.supermarket }).locator("..").click();
  await page.getByRole("button", { name: text.moreDetails }).click();
  const store = page.getByRole("combobox", { name: text.store });
  await store.click();
  await store.pressSequentially("Shufersal");
  await page.getByRole("option").filter({ hasText: "Shufersal" }).click();
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await page
    .locator("section[aria-labelledby=month-expenses]")
    .getByRole("listitem")
    .first()
    .getByRole("link")
    .click();
  await page.waitForURL(/\/money\/expenses\//);
  await expect(
    page
      .getByRole("combobox", { name: text.store })
      .locator("xpath=..")
      .locator("[data-slot=badge]"),
  ).toHaveText(["Shufersal"]);

  // Money settings → Stores: rename, then hide.
  await page.goto("/money/settings/stores");
  await hydrated(page);
  await page.getByLabel(text.name).fill("Shufersal Deal");
  await page.getByRole("button", { name: text.rename }).click();
  await expect(page.getByText(text.renamed, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: text.hide("Shufersal Deal") }).click();
  await expect(page.getByText(text.hidden, { exact: true })).toBeVisible();
});
