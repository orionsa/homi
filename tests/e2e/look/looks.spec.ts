import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { lookBackgrounds, themeBackgrounds } from "../../../src/ui/theme";
import { isHebrew, rgb } from "../helpers";

// Spec 012, T001: the two looks and today's design, in the component gallery
// and through the design cookie (contracts/look.md). Each test names the
// design it wants, so all of them mean the same in every project.

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const hebrewOf = (testInfo: TestInfo) => isHebrew(testInfo.project.use.locale);

test("012 AC-4.4 the gallery shows either look, in either mode and language, or today's design", async ({
  page,
}, testInfo) => {
  const html = page.locator("html");
  const hebrew = hebrewOf(testInfo);
  for (const lang of ["he", "en"]) {
    for (const look of ["ocean", "night"] as const) {
      for (const theme of ["light", "dark"] as const) {
        await page.goto(`/dev/ui?lang=${lang}&theme=${theme}&look=${look}`);
        await expect(html).toHaveAttribute("data-look", look);
        await expect(html).not.toHaveAttribute("data-palette", /.*/);
        await expect(html).toHaveAttribute("dir", lang === "he" ? "rtl" : "ltr");
        expect(await background(page), `${look} ${theme}`).toBe(rgb(lookBackgrounds[look][theme]));
      }
    }
  }

  // The switches themselves, which keep each other's choices.
  await page.goto(`/dev/ui?lang=${hebrew ? "he" : "en"}&theme=dark&look=ocean`);
  await page
    .getByRole("button", { name: hebrew ? "כחול לילה" : "Night blue", exact: true })
    .click();
  await expect(page).toHaveURL(/look=night/);
  await expect(html).toHaveAttribute("data-look", "night");
  await expect(html).toHaveClass(/\bdark\b/);
  // The accent colours belong to today's design only.
  const rose = page.getByRole("button", { name: hebrew ? "ורד" : "Rose", exact: true });
  await expect(rose).toHaveCount(0);
  await page
    .getByRole("button", { name: hebrew ? "העיצוב הנוכחי" : "Today's design", exact: true })
    .click();
  await expect(page).toHaveURL(/look=current/);
  await expect(html).not.toHaveAttribute("data-look", /.*/);
  await expect(html).toHaveAttribute("data-palette", "teal");
  expect(await background(page)).toBe(rgb(themeBackgrounds.dark));
  await rose.click();
  await expect(html).toHaveAttribute("data-palette", "rose");
  await expect(html).toHaveClass(/\bdark\b/);
});

test("012 AC-1.3 both languages use Google Sans, and no request leaves Homi's address", async ({
  page,
  baseURL,
}) => {
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== baseURL) elsewhere.push(request.url());
  });
  /** The typefaces the page has downloaded. */
  const loaded = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      const names = [...document.fonts]
        .filter((font) => font.status === "loaded")
        .map((font) => font.family.replace(/["']/g, ""));
      return [...new Set(names)];
    });
  for (const lang of ["he", "en"]) {
    await page.goto(`/dev/ui?lang=${lang}&look=ocean`);
    await expect.poll(loaded, lang).toContain("Google Sans");
    expect(
      await page
        .getByRole("heading", { level: 2 })
        .first()
        .evaluate((element) => getComputedStyle(element).fontFamily),
      lang,
    ).toMatch(/^["']?Google Sans/);
  }
  // Today's design still uses today's typeface.
  await page.goto("/dev/ui?look=current");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(
    /^["']?Noto Sans/,
  );
  expect(elsewhere).toEqual([]);
});

test("012 AC-6.4 with the design cookie, today's design shows, and clearing it brings the new look back", async ({
  page,
}, testInfo) => {
  const html = page.locator("html");
  const hebrew = hebrewOf(testInfo);
  await page.goto(`/dev/ui?lang=${hebrew ? "he" : "en"}&theme=dark`);
  await page
    .getByRole("button", {
      name: hebrew
        ? "הצגת העיצוב הנוכחי בתצוגה המקדימה הזאת"
        : "Show today's design on this preview",
    })
    .click();
  await expect(html).toHaveAttribute("data-palette", "teal");
  // Back in the gallery, in the same language and mode.
  await expect(page).toHaveURL(new RegExp(`/dev/ui\\?lang=${hebrew ? "he" : "en"}&theme=dark$`));
  await expect(html).toHaveClass(/dark/);
  // On every page, not only the gallery.
  await page.goto("/sign-in");
  await expect(html).toHaveAttribute("data-palette", "teal");
  await expect(html).not.toHaveAttribute("data-look", /.*/);

  await page.goto(`/dev/ui?lang=${hebrew ? "he" : "en"}`);
  await page
    .getByRole("button", { name: hebrew ? "הצגת העיצוב החדש" : "Show the new look" })
    .click();
  await expect(html).toHaveAttribute("data-look", "ocean");
  await page.goto("/sign-in");
  await expect(html).toHaveAttribute("data-look", "ocean");
  await expect(html).not.toHaveAttribute("data-palette", /.*/);
});
