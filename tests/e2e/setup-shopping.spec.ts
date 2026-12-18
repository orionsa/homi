import type { Page } from "@playwright/test";

import { addShoppingTo, expect, houseOfTwo, test, type E2eNewcomer } from "./fixtures";
import { hydrated, signInTo } from "./helpers";

// Spec 005, T019: the "Shopping" setup step (AC-7.1–7.3; research R9). In
// Hebrew on both language projects, as a new member starts in Hebrew (like
// spec 002's and 003's setup tests).

async function createHouse(page: Page, newcomer: E2eNewcomer, name: string) {
  await signInTo(page, newcomer, "/new-house");
  await page.getByLabel("שם הבית").fill(name);
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
}

const checklistLinks = (page: Page) =>
  page.getByRole("region", { name: "להשלים את ההגדרה" }).getByRole("link");
const section = (page: Page, name: string) => page.getByRole("region", { name });
const SAVE = "שמירת מוצרי הקנייה";

/** The Supermarket list's items, by their names, from Shopping. */
async function supermarketItems(page: Page): Promise<string[]> {
  await page.goto("/shopping");
  await page
    .getByRole("main")
    .getByRole("button", { name: /סופרמרקט/ })
    .first()
    .click();
  await page.waitForURL("**/shopping/lists/**");
  await hydrated(page);
  return page.getByRole("main").getByRole("listitem").allInnerTexts();
}

test("005 AC-7.1 the Shopping step shows suggested items by group, none ticked", async ({
  page,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית הקניות");
  // After Money basics comes Shopping.
  await page.goto("/setup/money");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL("**/setup/shopping");
  await hydrated(page);
  await expect(page.getByText("שלב 5 מתוך 6")).toBeVisible();
  await expect(page.getByRole("heading", { name: "קניות", level: 1 })).toBeVisible();

  // By group, in the fixed order, in Hebrew.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "פירות וירקות",
    "מוצרי חלב וביצים",
    "לחם ומאפים",
    "בשר ודגים",
    "מזווה",
    "קפואים",
    "משקאות",
    "חטיפים ומתוקים",
    "ניקיון ובית",
    "טיפוח ובית מרקחת",
    "תינוקות",
    "פריטים משלכם",
  ]);
  await expect(section(page, "פירות וירקות").getByRole("checkbox")).toHaveCount(8);
  await expect(
    section(page, "מוצרי חלב וביצים").getByRole("checkbox", { name: "חלב" }),
  ).toBeVisible();
  // None ticked.
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(46);
});

test("005 AC-7.1 the admin can add their own item and change an item's group or quantity", async ({
  page,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית הבחירה");
  await page.goto("/setup/shopping");
  await hydrated(page);
  // Ticking shows the item's quantity and group.
  await page.getByRole("checkbox", { name: "חלב" }).click();
  await expect(page.getByRole("checkbox", { name: "חלב" })).toBeChecked();
  await page.getByLabel("חלב: כמות").fill("2");
  await expect(page.getByLabel("חלב: קבוצה")).toHaveValue("dairy");
  await page.getByRole("checkbox", { name: "עגבניות" }).click();
  await page.getByLabel("עגבניות: קבוצה").selectOption("other");
  // Unticking takes it back out.
  await page.getByRole("checkbox", { name: "בננות" }).click();
  await page.getByRole("checkbox", { name: "בננות" }).click();
  await expect(page.getByLabel("בננות: כמות")).toHaveCount(0);

  // Their own item, with a group.
  const own = section(page, "פריטים משלכם");
  await own.getByLabel("פריט", { exact: true }).fill("אוכל לכלב");
  await own.getByLabel("קבוצה", { exact: true }).selectOption("pantry");
  await own.getByRole("button", { name: "הוספת פריט" }).click();
  await expect(own.getByRole("checkbox", { name: "אוכל לכלב" })).toBeChecked();
  await expect(own.getByLabel("אוכל לכלב: קבוצה")).toHaveValue("pantry");
  // The same name twice is refused.
  await own.getByLabel("פריט", { exact: true }).fill("  אוכל   לכלב ");
  await own.getByRole("button", { name: "הוספת פריט" }).click();
  await expect(own.getByText("הפריט הזה כבר ברשימה.")).toBeVisible();
  // A suggested name typed by hand ticks that item, in its own group.
  await own.getByLabel("פריט", { exact: true }).fill("ביצים");
  await own.getByRole("button", { name: "הוספת פריט" }).click();
  await expect(page.getByRole("checkbox", { name: "ביצים" })).toBeChecked();
  await expect(page.getByLabel("ביצים: קבוצה")).toHaveValue("dairy");

  await page.getByRole("button", { name: SAVE }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await expect(page.getByText("מוצרי הקנייה נשמרו", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");

  const items = await supermarketItems(page);
  expect(items).toHaveLength(4);
  expect(items.find((text) => text.includes("חלב"))).toContain("2");
  // Tomatoes went to Other, as chosen.
  await expect(section(page, "אחר").getByText("עגבניות")).toBeVisible();
  await expect(section(page, "מזווה").getByText("אוכל לכלב")).toBeVisible();
});

test("005 AC-7.2 saved items become regular items and are on the current list", async ({
  page,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית הקבועים");
  await page.goto("/setup/shopping");
  await hydrated(page);
  for (const name of ["מלפפונים", "ביצים", "נייר טואלט"]) {
    await page.getByRole("checkbox", { name }).click();
  }
  await page.getByRole("button", { name: SAVE }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  // The step is done.
  await expect(checklistLinks(page).filter({ hasText: "מוצרי הקנייה" })).toHaveCount(0);

  const items = await supermarketItems(page);
  expect(items.map((text) => text.split("\n")[0]).sort()).toEqual(
    ["ביצים", "מלפפונים", "נייר טואלט"].sort(),
  );
  // The regular items, in the list's settings.
  await page.getByRole("link", { name: "הגדרות רשימה" }).click();
  await page.waitForURL("**/settings");
  for (const name of ["מלפפונים", "ביצים", "נייר טואלט"]) {
    await expect(page.getByRole("main").getByText(name, { exact: true })).toBeVisible();
  }
});

test("005 AC-7.3 an unfinished Shopping step is on the checklist, and finishing it twice adds nothing twice", async ({
  page,
  newcomer,
  outsider,
}) => {
  // A house made straight in the database, as houses made before shopping were,
  // with milk already a regular item and on the list.
  const house = await houseOfTwo("בית ותיק לקניות", newcomer, outsider, "he");
  await addShoppingTo(house.houseId, {
    regulars: [{ name: "חלב", group: "dairy" }],
    items: [{ name: "חלב", group: "dairy" }],
  });
  await signInTo(page, newcomer, "/");
  const step = checklistLinks(page).filter({ hasText: "לבחור את מוצרי הקנייה הקבועים" });
  await expect(step).toHaveAttribute("href", "/setup/shopping");
  await step.click();
  await page.waitForURL("**/setup/shopping");
  await hydrated(page);
  await page.getByRole("checkbox", { name: "חלב" }).click();
  await page.getByRole("checkbox", { name: "לחם" }).click();
  await page.getByRole("button", { name: SAVE }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(step).toHaveCount(0);

  // Again, from the step's address: nothing twice.
  await page.goto("/setup/shopping");
  await hydrated(page);
  await page.getByRole("checkbox", { name: "חלב" }).click();
  await page.getByRole("checkbox", { name: "לחם" }).click();
  await page.getByRole("button", { name: SAVE }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  const items = await supermarketItems(page);
  expect(items.map((text) => text.split("\n")[0]).sort()).toEqual(["חלב", "לחם"].sort());

  // An adult doesn't see the house's step, and can't open it.
  const adultContext = await page.context().browser()!.newContext({ locale: "he-IL" });
  const adultPage = await adultContext.newPage();
  await signInTo(adultPage, outsider, "/");
  await expect(
    checklistLinks(adultPage).filter({ hasText: "לבחור את מוצרי הקנייה הקבועים" }),
  ).toHaveCount(0);
  // The app's "page not found" (under the loading screen the status stays 200).
  await adultPage.goto("/setup/shopping");
  await expect(
    adultPage.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
  ).toBeVisible();
  await expect(adultPage.getByRole("button", { name: SAVE })).toHaveCount(0);
  await adultContext.close();
});
