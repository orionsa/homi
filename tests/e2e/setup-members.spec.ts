import type { Page } from "@playwright/test";

import { expect, test, type E2eNewcomer } from "./fixtures";
import { hydrated, signInTo } from "./helpers";

// Spec 002, T011: the members step and the setup checklist (US1). In Hebrew
// on both language projects, as a new member starts in Hebrew.

async function createHouse(page: Page, newcomer: E2eNewcomer, name: string) {
  await signInTo(page, newcomer, "/new-house");
  await page.getByLabel("שם הבית").fill(name);
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
}

const checklistLinks = (page: Page) =>
  page.getByRole("region", { name: "להשלים את ההגדרה" }).getByRole("link");

test("002 AC-1.5 the members step creates a link and adds a kid", async ({ page, newcomer }) => {
  await createHouse(page, newcomer, "בית החברים");
  await page.goto("/setup/members");
  await expect(page.getByText("שלב 3 מתוך 6")).toBeVisible();

  await page.getByRole("button", { name: "יצירת קישור הזמנה" }).click();
  const link = page.getByTestId("invite-link");
  await expect(link).toHaveText(/\/join\/[A-Za-z0-9_-]{43}$/);
  const first = await link.textContent();
  // Each press makes a new link.
  await page.getByRole("button", { name: "יצירת קישור הזמנה" }).click();
  await expect(link).not.toHaveText(first!);

  await page.getByLabel("שם", { exact: true }).fill("נועה");
  await page.getByLabel("תאריך לידה (לא חובה)").fill("2019-04-02");
  await page.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByText("נועה נוסף/ה לבית", { exact: true })).toBeVisible();
  // The form starts again, empty.
  await expect(page.getByLabel("שם", { exact: true })).toHaveValue("");
});

test("002 AC-1.7 the checklist lists unfinished steps and disappears when done", async ({
  page,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית הרשימה");
  await page.goto("/");
  await expect(checklistLinks(page)).toHaveText([
    "להוסיף את השם, התמונה והצבע שלך",
    "להזמין את שאר בני הבית",
    "להגדיר את בסיס הכסף",
    "לבחור את מוצרי הקנייה הקבועים",
    "להתקין ולהפעיל התראות",
  ]);

  // Finishing the members step takes it off; "Money basics" (spec 003) and
  // "Shopping" (spec 005) come next and are skipped here.
  await checklistLinks(page).filter({ hasText: "להזמין" }).click();
  await page.waitForURL("**/setup/members");
  await page.getByRole("button", { name: "סיום" }).click();
  await page.waitForURL("**/setup/money");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL("**/setup/shopping");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await stepShown(page);
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(checklistLinks(page)).toHaveText([
    "להוסיף את השם, התמונה והצבע שלך",
    "להגדיר את בסיס הכסף",
    "לבחור את מוצרי הקנייה הקבועים",
    "להתקין ולהפעיל התראות",
  ]);
  await checklistLinks(page).filter({ hasText: "בסיס הכסף" }).click();
  await page.waitForURL("**/setup/money");
  await page.getByRole("button", { name: "שמירת בסיס הכסף" }).click();
  await page.waitForURL("**/setup/shopping");
  await page.getByRole("button", { name: "שמירת מוצרי הקנייה" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await stepShown(page);
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(checklistLinks(page)).toHaveText([
    "להוסיף את השם, התמונה והצבע שלך",
    "להתקין ולהפעיל התראות",
  ]);

  // Saving "you" goes on to the personal step still to do (spec 008).
  await checklistLinks(page).first().click();
  await page.waitForURL("**/setup/you");
  await expect(page.getByText("שלב 2 מתוך 6")).toHaveCount(0);
  await page.getByRole("button", { name: "שמירה והמשך" }).click();
  // Spec 008: then "Install and notifications", skipped here.
  await page.waitForURL("**/setup/notifications");
  await stepShown(page);
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(checklistLinks(page)).toHaveText(["להתקין ולהפעיל התראות"]);
});

test("002 AC-1.8 leaving after the house step keeps the house and the checklist", async ({
  page,
  context,
  newcomer,
}) => {
  await createHouse(page, newcomer, "בית שנשאר");
  // As if the app were closed here and opened again later.
  await page.close();
  const again = await context.newPage();
  await again.goto("/");
  await expect(again.getByTestId("page-body").getByText("בית שנשאר")).toBeVisible();
  await expect(checklistLinks(again)).toHaveCount(5);
});

test("an adult can't open the members step", async ({ page, member }) => {
  // The app's "page not found". (Pages under the loading screen have already
  // started answering by then, so the status stays 200; the page is the same.)
  await signInTo(page, member, "/setup/members");
  await expect(page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /יצירת קישור הזמנה|Create an invite link/ }),
  ).toHaveCount(0);
});

/**
 * The "Install and notifications" step has loaded (spec 008), and the
 * previous step's message ("Shopping items saved") has gone. On an iPhone the
 * step adds its home-screen help once it runs in the browser, which moves
 * "Skip" down under that message; a click there would land on the message
 * and keep it open (a message waits while the pointer is on it).
 */
async function stepShown(page: Page): Promise<void> {
  await hydrated(page);
  await expect(page.getByRole("heading", { name: "התקנה והתראות", level: 1 })).toBeVisible();
  await expect(page.locator('[data-slot="toast-viewport"] li')).toHaveCount(0, { timeout: 10_000 });
}
