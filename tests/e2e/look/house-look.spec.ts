import type { Page, TestInfo } from "@playwright/test";

import { lookBackgrounds } from "../../../src/ui/theme";
import { expect, houseOfTwo, test } from "../fixtures";
import { designOf, goTo, hydrated, isHebrew, rgb, signInTo } from "../helpers";

// Spec 012, T013: the house chooses its look (US2). Each test has a house of
// its own: `newcomer` is its admin and `outsider` its adult. Today's design,
// with the accent colours, is in house-settings.spec.ts and create-house.spec.ts.

const TEXT = {
  he: {
    houseSettings: "הגדרות הבית",
    colours: "צבעי הבית",
    ocean: "אוקיינוס",
    night: "כחול לילה",
    accent: "צבע הבית",
    today: "היום",
    save: "שמירה",
    saved: "נשמר",
  },
  en: {
    houseSettings: "House settings",
    colours: "House colours",
    ocean: "Ocean",
    night: "Night blue",
    accent: "The house's colour",
    today: "Today",
    save: "Save",
    saved: "Saved",
  },
};
const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const skipsToday = (testInfo: TestInfo) =>
  test.skip(designOf(testInfo) === "current", "Today's design has no looks to choose.");

const choose = (page: Page, name: string) =>
  page.locator("label", { has: page.getByRole("radio", { name, exact: true }) }).click();

/** The page is in the look, and its background really is that look's. */
async function expectLook(page: Page, look: "ocean" | "night", mode: "light" | "dark" = "light") {
  await expect(page.locator("html")).toHaveAttribute("data-look", look);
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    rgb(lookBackgrounds[look][mode]),
  );
}

test("012 AC-2.1 House colours shows both looks, with the house's marked", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Look choice house", newcomer, outsider, languageOf(testInfo));
  // An adult, not an admin.
  await signInTo(page, outsider, "/settings/house");
  const group = page.getByRole("group", { name: text.colours, exact: true });
  await expect(group.getByRole("radio")).toHaveCount(2);
  await expect(group.getByRole("radio", { name: text.ocean, exact: true })).toBeChecked();
  await expect(group.getByRole("radio", { name: text.night, exact: true })).not.toBeChecked();
  // Each is drawn in its own colours, whatever the page's.
  for (const look of ["ocean", "night"] as const) {
    await expect(group.locator(`[data-look="${look}"]`)).toHaveCSS(
      "background-color",
      rgb(lookBackgrounds[look].light),
    );
  }
  // In place of the accent colour.
  await expect(page.getByRole("group", { name: text.accent, exact: true })).toHaveCount(0);
});

test("012 AC-2.2 choosing previews at once, and another member sees it on their next screen", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  const language = languageOf(testInfo);
  const text = TEXT[language];
  await houseOfTwo("Look preview house", newcomer, outsider, language);
  const context = await browser.newContext({ baseURL, locale: testInfo.project.use.locale });
  try {
    const admin = await context.newPage();
    await signInTo(admin, newcomer, "/");
    await expectLook(admin, "ocean");

    await signInTo(page, outsider, "/settings/house");
    await hydrated(page);
    await choose(page, text.night);
    await expectLook(page, "night");
    // Leaving without saving puts the saved one back, without a reload.
    await goTo(page, text.today);
    await page.waitForURL((url) => url.pathname === "/");
    await expectLook(page, "ocean");

    await goTo(page, text.houseSettings);
    await page.waitForURL("**/settings/house");
    await hydrated(page);
    await choose(page, text.night);
    await page.getByRole("button", { name: text.save, exact: true }).click();
    await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
    await goTo(page, text.today);
    await page.waitForURL((url) => url.pathname === "/");
    await expectLook(page, "night");

    // The other member, on their next screen.
    await admin.goto("/members");
    await expectLook(admin, "night");
  } finally {
    await context.close();
  }
});

test("012 AC-2.3 creating a house offers the two looks, with Ocean chosen", async ({
  page,
  newcomer,
}, testInfo) => {
  skipsToday(testInfo);
  // Before there's a member, the screens are in Hebrew.
  const text = TEXT.he;
  await signInTo(page, newcomer, "/new-house");
  await hydrated(page);
  const group = page.getByRole("group", { name: text.colours, exact: true });
  await expect(group.getByRole("radio")).toHaveCount(2);
  await expect(group.getByRole("radio", { name: text.ocean, exact: true })).toBeChecked();
  await expect(page.getByRole("group", { name: text.accent, exact: true })).toHaveCount(0);

  await page.getByLabel("שם הבית").fill("בית הלילה");
  await choose(page, text.night);
  await expectLook(page, "night");
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
  // Saved with the house: still there after loading the page again.
  await page.reload();
  await expectLook(page, "night");
});

test("012 AC-2.6 a member's light or dark mode stays when the look changes", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  const language = languageOf(testInfo);
  const text = TEXT[language];
  await houseOfTwo("Look mode house", newcomer, outsider, language);
  const context = await browser.newContext({ baseURL, locale: testInfo.project.use.locale });
  try {
    // The admin keeps dark mode on; the adult follows the device, which is light.
    const admin = await context.newPage();
    await signInTo(admin, newcomer, "/profile");
    await hydrated(admin);
    await admin
      .getByRole("button", { name: language === "he" ? "כהה" : "Dark", exact: true })
      .click();
    await expect(admin.locator("html")).toHaveClass(/\bdark\b/);
    await admin.goto("/");
    await expectLook(admin, "ocean", "dark");

    await signInTo(page, outsider, "/settings/house");
    await hydrated(page);
    await choose(page, text.night);
    await page.getByRole("button", { name: text.save, exact: true }).click();
    await expect(page.getByText(text.saved, { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/\bsystem\b/);
    await expectLook(page, "night", "light");

    await admin.goto("/");
    await expect(admin.locator("html")).toHaveClass(/\bdark\b/);
    await expectLook(admin, "night", "dark");
  } finally {
    await context.close();
  }
});
