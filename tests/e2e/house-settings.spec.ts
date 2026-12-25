import type { Browser, Page, TestInfo } from "@playwright/test";

import { addKidTo, expect, houseOfTwo, storedPhotoBytes, test, type E2eNewcomer } from "./fixtures";
import { bigPicture, designOf, goTo, isHebrew, signInTo, watchCspViolations } from "./helpers";

// Spec 002, T016: house settings, the full profile, and who may change whose
// profile (US4). Each test has a house of its own: `newcomer` is its admin
// and `outsider` its adult, both in the project's language.

const TEXT = {
  he: {
    houseSettings: "הגדרות הבית",
    houseName: "שם הבית",
    rose: "ורד",
    night: "כחול לילה",
    cover: "תמונת שער",
    save: "שמירה",
    saved: "נשמר",
    members: "בני הבית",
    yourName: "השם שלך",
    yourPhoto: "התמונה שלך",
    colour: (n: number) => `צבע ${n}`,
    notFound: "הדף לא נמצא",
  },
  en: {
    houseSettings: "House settings",
    houseName: "The house's name",
    rose: "Rose",
    night: "Night blue",
    cover: "Cover photo",
    save: "Save",
    saved: "Saved",
    members: "Members",
    yourName: "Your name",
    yourPhoto: "Your photo",
    colour: (n: number) => `Colour ${n}`,
    notFound: "Page not found",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Browsers a test opened for itself, closed after it. */
const closeAfterTest: (() => Promise<void>)[] = [];
test.afterEach(async () => {
  for (const close of closeAfterTest.splice(0)) await close();
});

async function otherPhone(
  browser: Browser,
  baseURL: string | undefined,
  testInfo: TestInfo,
  login: E2eNewcomer,
  path: string,
): Promise<Page> {
  const context = await browser.newContext({ baseURL, locale: testInfo.project.use.locale });
  closeAfterTest.push(() => context.close());
  const page = await context.newPage();
  await signInTo(page, login, path);
  return page;
}

/** Waits until the page's scripts run, so a pick isn't lost before hydration. */
async function hydrated(page: Page) {
  await page.waitForFunction(() => document.readyState === "complete");
  await page.waitForLoadState("networkidle");
}

test("002 AC-4.1 house changes show for the other member", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  const violations = watchCspViolations(page);
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("בית לפני", newcomer, outsider, languageOf(testInfo));

  // The adult changes the house.
  await signInTo(page, outsider, "/");
  await goTo(page, text.houseSettings);
  await page.waitForURL("**/settings/house");
  await hydrated(page);
  await page.getByLabel(text.houseName).fill("בית אחרי");
  await page.locator("label", { has: page.getByRole("radio", { name: "🌊" }) }).click();
  // The house's colours: its look, or its accent colour in today's design (spec 012).
  const [name, attribute, value] =
    designOf(testInfo) === "look"
      ? [text.night, "data-look", "night"]
      : [text.rose, "data-palette", "rose"];
  await page.locator("label", { has: page.getByRole("radio", { name }) }).click();
  // They show on the page at once, before saving.
  await expect(page.locator("html")).toHaveAttribute(attribute, value);
  const picture = {
    name: "cover.png",
    mimeType: "image/png",
    buffer: await bigPicture(page, 900, 300),
  };
  const cover = page.getByRole("group", { name: text.cover });
  await cover.locator('input[type="file"][accept="image/*"]').setInputFiles(picture);
  await expect(cover.locator("img")).toHaveAttribute("src", /^blob:/);
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();

  // The adult's home shows it, in the new colours.
  const showsTheHousesColour = async (target: Page) =>
    expect(target.locator("html")).toHaveAttribute(attribute, value);
  await page.goto("/");
  await showsTheHousesColour(page);
  await expect(page.getByTestId("page-body").getByText("בית אחרי", { exact: true })).toBeVisible();
  await expect(page.getByTestId("house-emoji")).toHaveText("🌊");
  const coverImage = page.locator('main img[src^="/photos/"]');
  await expect(coverImage).toHaveCount(1);
  expect(await storedPhotoBytes((await coverImage.getAttribute("src"))!)).toBeLessThanOrEqual(
    300 * 1024,
  );

  // The admin sees it on their next screen.
  const admin = await otherPhone(browser, baseURL, testInfo, newcomer, "/");
  await showsTheHousesColour(admin);
  await expect(admin.getByTestId("page-body").getByText("בית אחרי", { exact: true })).toBeVisible();
  await expect(admin.getByTestId("house-emoji")).toHaveText("🌊");
  await expect(admin.locator('main img[src^="/photos/"]')).toHaveCount(1);
  expect(violations).toEqual([]);
});

test("002 AC-4.4 an uploaded photo is under 300 KB and shown", async ({
  page,
  browser,
  baseURL,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("בית התמונות", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, outsider, "/profile");
  await hydrated(page);
  const picture = {
    name: "me.png",
    mimeType: "image/png",
    buffer: await bigPicture(page, 1200, 1200),
  };
  expect(picture.buffer.length).toBeGreaterThan(300 * 1024);
  const photo = page.getByRole("group", { name: text.yourPhoto });
  await photo.locator('input[type="file"][accept="image/*"]').setInputFiles(picture);
  await expect(photo.locator("img")).toHaveAttribute("src", /^blob:/);
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(page.getByText(text.saved, { exact: true })).toBeVisible();

  // Stored small, and shown from Homi's own address to the other member.
  const admin = await otherPhone(browser, baseURL, testInfo, newcomer, "/members");
  const avatar = admin
    .getByTestId("member-row")
    .filter({ has: admin.getByTitle(house.adultName, { exact: true }) })
    .locator('img[src^="/photos/"]');
  await expect(avatar).toHaveCount(1);
  const bytes = await storedPhotoBytes((await avatar.getAttribute("src"))!);
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThanOrEqual(300 * 1024);
});

test("002 AC-4.5 an adult can't open a kid's page", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("בית הילדים", newcomer, outsider, languageOf(testInfo));
  const kidId = await addKidTo(house.houseId, "Noa");
  await signInTo(page, outsider, "/members");
  // The kid is listed, but nothing opens their page.
  const kidRow = page.getByTestId("member-row").filter({ hasText: "Noa" });
  await expect(kidRow).toBeVisible();
  await expect(kidRow.getByRole("link")).toHaveCount(0);
  for (const path of [`/members/${kidId}`, `/members/${house.adminId}`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: text.notFound })).toBeVisible();
  }
});
