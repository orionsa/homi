import type { Page } from "@playwright/test";

import { expect, houseOfTwo, test, type E2eNewcomer } from "./fixtures";
import { hydrated, signInTo } from "./helpers";
import { thisMonth } from "./money-dates";

// Spec 003, T024: "Money basics" in the guided steps and the checklist (User
// Story 8). In Hebrew on both language projects, as a new member starts in
// Hebrew (like spec 002's setup tests).

async function createHouse(page: Page, newcomer: E2eNewcomer, name: string) {
  await signInTo(page, newcomer, "/new-house");
  await page.getByLabel("שם הבית").fill(name);
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
}

const checklistLinks = (page: Page) =>
  page.getByRole("region", { name: "להשלים את ההגדרה" }).getByRole("link");

test("003 AC-8.1 after the members step comes Money basics, skippable", async ({
  page,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית הכסף");
  await page.goto("/setup/members");
  await hydrated(page);
  await page.getByRole("button", { name: "סיום" }).click();
  await page.waitForURL("**/setup/money");
  await expect(page.getByText("שלב 4 מתוך 6")).toBeVisible();
  await expect(page.getByRole("heading", { name: "בסיס הכסף" })).toBeVisible();
  // Skipping goes on to "Shopping" (spec 005), skipped too.
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL("**/setup/shopping");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(checklistLinks(page).filter({ hasText: "בסיס הכסף" })).toHaveCount(1);
});

test("003 AC-8.2 a contribution per adult and the common bills with their settings", async ({
  page,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית הבסיס");
  await page.goto("/setup/money");
  await hydrated(page);
  // One contribution field per adult (here, the admin alone).
  await expect(page.getByLabel(/ההשתתפות החודשית של/)).toHaveCount(1);
  // The common bills, with their suggested settings.
  for (const bill of ["משכנתא או שכירות", "ארנונה", "חשמל", "מים", "אינטרנט", "ביטוח דירה"]) {
    await expect(page.getByRole("group", { name: bill })).toBeVisible();
  }
  await expect(page.getByLabel("חשמל: כל כמה זמן")).toHaveValue("bimonthly");
  await expect(page.getByLabel("חשמל: סכום")).toHaveValue("variable");
  await expect(page.getByLabel("ארנונה: כל כמה זמן")).toHaveValue("bimonthly");
  await expect(page.getByLabel("ארנונה: סכום")).toHaveValue("fixed");
  await expect(page.getByLabel("אינטרנט: כל כמה זמן")).toHaveValue("monthly");
  // The first payment is suggested on the 10th of this month, so the bills count now.
  await expect(
    page.getByRole("group", { name: "משכנתא או שכירות" }).locator("input[type=date]"),
  ).toHaveValue(`${thisMonth()}-10`);

  await page.getByLabel(/ההשתתפות החודשית של/).fill("12000");
  await page
    .getByRole("group", { name: "משכנתא או שכירות" })
    .getByLabel("סכום לכל תשלום")
    .fill("4200");
  await page.getByRole("group", { name: "חשמל" }).getByLabel("סכום לכל תשלום").fill("840");
  await page.getByRole("button", { name: "שמירת בסיס הכסף" }).click();
  // Then "Shopping" (spec 005), skipped here.
  await page.waitForURL("**/setup/shopping");
  await expect(page.getByText("בסיס הכסף נשמר", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(checklistLinks(page).filter({ hasText: "בסיס הכסף" })).toHaveCount(0);

  await page.goto("/money/bills");
  await expect(page.getByRole("listitem").filter({ hasText: "משכנתא או שכירות" })).toContainText(
    "₪4,200.00",
  );
  await expect(page.getByRole("listitem").filter({ hasText: "חשמל" })).toContainText("₪840.00");
  await expect(page.getByRole("listitem").filter({ hasText: "ארנונה" })).toHaveCount(0);
  // This month already counts the mortgage.
  await page.goto("/money");
  await expect(page.locator("section[aria-labelledby=month-expenses]")).toContainText(
    "משכנתא או שכירות",
  );
  await page.goto("/money/income");
  await expect(
    page.locator("section[aria-labelledby=recurring-income]").getByRole("listitem"),
  ).toContainText("₪12,000.00");
});

test("003 AC-8.4 a house from before shows Money basics in the checklist", async ({
  page,
  newcomer,
  outsider,
}) => {
  // A house made straight in the database, as houses made before money were.
  await houseOfTwo("בית ותיק", newcomer, outsider, "he");
  await signInTo(page, newcomer, "/");
  await expect(checklistLinks(page).filter({ hasText: "בסיס הכסף" })).toHaveAttribute(
    "href",
    "/setup/money",
  );
  // An adult doesn't see the house's step.
  const adultContext = await page.context().browser()!.newContext({ locale: "he-IL" });
  const adultPage = await adultContext.newPage();
  await signInTo(adultPage, outsider, "/");
  await expect(checklistLinks(adultPage).filter({ hasText: "בסיס הכסף" })).toHaveCount(0);
  await adultContext.close();
});
