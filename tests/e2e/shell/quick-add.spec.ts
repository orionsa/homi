import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../fixtures";
import { hydrated, isHebrew, isWide, signInWithForm } from "../helpers";
import { moneyHouse, moneyScreensOf } from "./money-screens";

// Spec 006, T003 and T007: "+" for quick add. With money and shopping on (as
// here), there are two kinds, an expense and a shopping item (spec 005,
// T010), so "+" opens a menu of them (AC-1.6); quick add comes back to the
// screen it was opened from. One kind alone goes straight to its screen
// (the QuickAddButton's own tests); with nothing to add (money off in
// production) there's no "+": tests/e2e/production/shell.spec.ts checks that.

// Every money screen in one test: more time than the usual 30 seconds.
test.describe.configure({ timeout: 120_000 });

/** The "+": floating on phones, the labelled button in the sidebar on computers. */
function plus(page: Page): Locator {
  return page.getByTestId(isWide(page) ? "quick-add-labelled" : "quick-add-floating");
}

test("006 AC-1.6 plus opens quick add for an expense from every framed screen", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const house = await moneyHouse("בית הפלוס", newcomer, outsider, hebrew ? "he" : "en");
  await page.goto("/sign-in");
  await signInWithForm(page, newcomer.email, newcomer.password);

  const framed = [
    "/",
    "/members",
    "/profile",
    "/settings/house",
    ...(await moneyScreensOf(house)).map((screen) => screen.path),
  ].filter((path) => path !== "/money/expenses/new");
  for (const path of framed) {
    await page.goto(path);
    await expect(page.getByTestId("page-body"), path).toBeVisible();
    await hydrated(page);
    // A form that starts in its amount field (the refund) hides the floating
    // "+" while typing, by design; leave the field first.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(plus(page), path).toBeVisible();
    await expect(plus(page), path).toHaveAccessibleName(hebrew ? "הוספה" : "Add");
  }

  // From a screen outside money: the menu, then the new expense, and back again.
  await page.goto("/members");
  await hydrated(page);
  await plus(page).click();
  const kinds = page.getByRole("menuitem");
  // Spec 007: Task and Event join between them (ui-ux.md's order).
  await expect(kinds).toHaveText(
    hebrew
      ? ["הוצאה", "משימה", "אירוע", "פריט לקנייה"]
      : ["Expense", "Task", "Event", "Shopping item"],
  );
  await kinds.first().click();
  await page.waitForURL((url) => url.pathname === "/money/expenses/new");
  expect(new URL(page.url()).searchParams.get("back")).toBe("/members");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    hebrew ? "הוצאה חדשה" : "New expense",
  );
  // Quick add itself has no floating "+".
  await expect(page.getByTestId("quick-add-floating")).toHaveCount(0);
  await page
    .locator("header")
    .first()
    .getByRole("link", { name: hebrew ? "חזרה" : "Back" })
    .click();
  await page.waitForURL((url) => url.pathname === "/members");
});

test("006 AC-1.7 plus never covers the last row or the save button", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const house = await moneyHouse("בית הכיסוי", newcomer, outsider, hebrew ? "he" : "en");
  await page.goto("/sign-in");
  await signInWithForm(page, newcomer.email, newcomer.password);
  test.skip(isWide(page), "On computers the + is in the sidebar, never over the content.");

  const screens = await moneyScreensOf(house);
  for (const { path } of screens.filter((screen) => screen.path !== "/money/expenses/new")) {
    await page.goto(path);
    await expect(page.getByTestId("page-body"), path).toBeVisible();
    await hydrated(page);
    // A form that starts in its amount field hides the "+" while typing; leave the field.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const button = (await page.getByTestId("quick-add-floating").boundingBox())!;
    // The last control in the content (a row's link, or a form's save button)
    // ends above the "+" when the screen is scrolled to the end.
    const lastBottom = await page.getByTestId("page-body").evaluate((body) => {
      const controls = [...body.querySelectorAll("a, button")].filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
      });
      return Math.max(...controls.map((element) => element.getBoundingClientRect().bottom));
    });
    expect(lastBottom, path).toBeLessThanOrEqual(button.y);
  }
});
