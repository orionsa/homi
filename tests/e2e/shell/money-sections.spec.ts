import type { Page } from "@playwright/test";

import { expect, test, type E2eNewcomer } from "../fixtures";
import { isHebrew, signInWithForm } from "../helpers";
import { moneyHouse, moneyScreensOf, SECTION_NAMES, type MoneySection } from "./money-screens";

// Spec 006, T007: money's section bar (AC-5.1, AC-5.2) on every money
// screen, at phone and computer size, in the project's language. Each test
// has a seeded house of its own: the newcomer is its admin.

// Every money screen in one test: more time than the usual 30 seconds.
test.describe.configure({ timeout: 120_000 });

const ORDER: MoneySection[] = ["month", "bills", "income", "tags", "settings"];

async function signIn(page: Page, who: E2eNewcomer) {
  await page.goto("/sign-in?next=%2Fmoney");
  await signInWithForm(page, who.email, who.password);
  await page.waitForURL((url) => url.pathname === "/money");
}

const bar = (page: Page, hebrew: boolean) =>
  page.getByRole("navigation", { name: hebrew ? "חלקי הכסף" : "Money sections" });

test("006 AC-5.1 every money screen has the section bar with the current section", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const names = SECTION_NAMES[hebrew ? "he" : "en"];
  const house = await moneyHouse("בית הסרגל", newcomer, outsider, hebrew ? "he" : "en");
  await signIn(page, newcomer);

  for (const { path, section } of await moneyScreensOf(house)) {
    await page.goto(path);
    const sections = bar(page, hebrew);
    await expect(sections, path).toBeVisible();
    // Under the screen's title, in the content.
    const title = (await page.locator("header").first().boundingBox())!;
    const box = (await sections.boundingBox())!;
    expect(box.y, path).toBeGreaterThanOrEqual(title.y + title.height - 1);

    const links = sections.getByRole("link");
    await expect(links, path).toHaveText(ORDER.map((id) => names[id]));
    // Only the screen's own section is marked.
    const current = sections.locator('[aria-current="page"]');
    await expect(current, path).toHaveCount(1);
    await expect(current, path).toHaveText(names[section]);
    for (const link of await links.all()) {
      const size = (await link.boundingBox())!;
      expect(size.width, path).toBeGreaterThanOrEqual(44);
      expect(size.height, path).toBeGreaterThanOrEqual(44);
    }
  }

  // Each section is reached from the bar.
  await page.goto("/money");
  await bar(page, hebrew).getByRole("link", { name: names.tags }).click();
  await page.waitForURL((url) => url.pathname === "/money/tags");
  await expect(bar(page, hebrew).locator('[aria-current="page"]')).toHaveText(names.tags);
});

test("006 AC-5.2 money's section bar fits on computers and scrolls on phones", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = isHebrew(testInfo.project.use.locale);
  const names = SECTION_NAMES[hebrew ? "he" : "en"];
  await moneyHouse("בית הגלילה", newcomer, outsider, hebrew ? "he" : "en");
  await signIn(page, newcomer);
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  const widths = wide ? [1024, 1440] : [320, 390];

  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    // Settings is the last section: on a phone it's off the screen until scrolled to.
    await page.goto("/money/settings");
    const sections = bar(page, hebrew);
    const list = sections.getByRole("list");
    await expect(list).toBeVisible();
    const links = await sections.getByRole("link").all();

    // Never a second line: every section on the same row.
    const tops = await Promise.all(links.map(async (link) => (await link.boundingBox())!.y));
    expect(Math.max(...tops) - Math.min(...tops), `at ${width}`).toBeLessThan(1);

    const { scrollWidth, clientWidth } = await list.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    // The current section is scrolled into view inside the bar.
    const shown = (await list.boundingBox())!;
    const current = (await sections.getByRole("link", { name: names.settings }).boundingBox())!;
    expect(current.x, `at ${width}`).toBeGreaterThanOrEqual(shown.x - 1);
    expect(current.x + current.width, `at ${width}`).toBeLessThanOrEqual(shown.x + shown.width + 1);

    if (wide) {
      // Every section fits, with no fade.
      expect(scrollWidth, `at ${width}`).toBeLessThanOrEqual(clientWidth + 1);
      await expect(page.getByTestId("section-tabs-fade-start")).toBeHidden();
      await expect(page.getByTestId("section-tabs-fade-end")).toBeHidden();
    } else {
      // It scrolls sideways, and the edge with more to see fades.
      expect(scrollWidth, `at ${width}`).toBeGreaterThan(clientWidth);
      await expect(page.getByTestId("section-tabs-fade-start")).toBeVisible();
      // The page itself never scrolls sideways.
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth, `at ${width}`).toBeLessThanOrEqual(width);
    }
  }
});
