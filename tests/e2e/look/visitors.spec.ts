import type { Page, TestInfo } from "@playwright/test";

import { lookBackgrounds } from "../../../src/ui/theme";
import { expect, test } from "../fixtures";
import { designOf, isHebrew, rgb, signInTo } from "../helpers";

// Spec 012, T011: the screens of people who are signed out or have no house.
// What they say and do is specs 001, 002 and 004's tests, which run in both
// designs; these check that they're drawn in Ocean.

const MODES = ["light", "dark"] as const;
const skipsToday = (testInfo: TestInfo) =>
  test.skip(designOf(testInfo) === "current", "Today's design has its own tests.");

/** The screen that's open is in Ocean, and follows the device from light to dark without a reload. */
async function expectOcean(page: Page, screen: string) {
  const html = page.locator("html");
  await expect(html, screen).toHaveAttribute("data-look", "ocean");
  await expect(html, screen).toHaveClass(/\bsystem\b/);
  for (const mode of MODES) {
    await page.emulateMedia({ colorScheme: mode });
    const colour = lookBackgrounds.ocean[mode];
    await expect(page.locator("body"), `${screen} ${mode}`).toHaveCSS(
      "background-color",
      rgb(colour),
    );
    // The phone's bar is the page's background.
    await expect(
      page.locator(`meta[name="theme-color"][media="(prefers-color-scheme: ${mode})"]`),
      `${screen} ${mode}`,
    ).toHaveAttribute("content", colour);
  }
  await expect(page.locator("body"), screen).toHaveCSS("font-family", /^["']?Google Sans/);
  // At most one solid button in each form or card here too (AC-4.1).
  const most = await page
    .locator('main form, main [data-slot="card"]')
    .evaluateAll((all) =>
      Math.max(0, ...all.map((each) => each.querySelectorAll('[data-variant="default"]').length)),
    );
  expect(most, screen).toBeLessThanOrEqual(1);
}

test("012 AC-1.6 every visitor's screen is in Ocean, in the device's mode", async ({
  page,
}, testInfo) => {
  skipsToday(testInfo);
  const hebrew = isHebrew(testInfo.project.use.locale);
  await page.goto("/");
  // Everyone starts in Hebrew; the choice of English goes with them.
  if (!hebrew) await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", hebrew ? "he" : "en");
  for (const address of ["/", "/sign-in", "/privacy", "/terms"]) {
    await page.goto(address);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expectOcean(page, address);
  }
  // The name is ordinary text in the look's colour (docs/product/ui-ux.md "Brand").
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const name = page.getByRole("heading", { name: "Homi" });
  await expect(name).toHaveCSS("color", rgb("#0a4e6b"));
  await expect(name).toHaveCSS("font-weight", "700");
  await expect(name).toHaveCSS("font-family", /^["']?Google Sans/);
});

test("012 AC-1.6 someone signed in without a house sees Ocean too, down to an invite", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  await signInTo(page, newcomer, "/no-house");
  for (const address of ["/no-house", "/new-house", "/join", `/join/${"x".repeat(43)}`]) {
    await page.goto(address);
    await expect(page).toHaveURL(new RegExp(`${address}$`));
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expectOcean(page, address);
  }

  // A real invite: this person makes a house, and someone else opens its link.
  await page.goto("/new-house");
  await page.getByLabel("שם הבית").fill("Look invite house");
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
  await page.goto("/setup/members");
  await page.getByRole("button", { name: "יצירת קישור הזמנה" }).click();
  const invite = new URL((await page.getByTestId("invite-link").textContent())!).pathname;
  const context = await browser.newContext({ baseURL, locale: testInfo.project.use.locale });
  try {
    const theirs = await context.newPage();
    await signInTo(theirs, outsider, invite);
    await expect(theirs.getByRole("heading", { name: "Look invite house" })).toBeVisible();
    await expectOcean(theirs, "an invite");
  } finally {
    await context.close();
  }
});
