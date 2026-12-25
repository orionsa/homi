import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "../fixtures";
import { designOf, hydrated, isHebrew, isWide, openAsMember, openNavigation } from "../helpers";

// Spec 012, T003: the frame in the new look. How the menu, "+" and the section
// bars behave is spec 006's tests (tests/e2e/shell/), which run in both
// designs. These check what the look changes: in the gallery, whose sample
// menu is the app's own list, and once in the app itself.

const LOOKS = ["ocean", "night"] as const;
const LARGE = ["today", "tasks", "money", "shopping"];
const SMALL = ["events", "documents", "houseSettings", "members", "profile"];

async function openGallery(page: Page, testInfo: TestInfo, look: string) {
  const lang = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  await page.goto(`/dev/ui?lang=${lang}&theme=light&look=${look}`);
  await hydrated(page);
}

const section = (page: Page, component: string) =>
  page.locator(`section[aria-labelledby="gallery-${component}"]`);

/** A colour token's value inside `at`, as the browser reports it. */
const token = (at: Locator, name: string) =>
  at.evaluate((element, property) => {
    const probe = document.createElement("i");
    probe.style.backgroundColor = `var(${property})`;
    element.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, name);

/** Each item of a menu: its id, height and text size, in the order drawn. */
const itemsOf = (menu: Locator) =>
  menu.locator("a[data-nav-item]").evaluateAll((links) =>
    links.map((link) => ({
      id: link.getAttribute("data-nav-item"),
      height: link.getBoundingClientRect().height,
      text: parseFloat(getComputedStyle(link).fontSize),
    })),
  );

/** The same items in the same order, the first four larger than the rest. */
async function expectSizedMenu(menu: Locator) {
  const items = await itemsOf(menu);
  expect(items.map((item) => item.id)).toEqual([...LARGE, ...SMALL]);
  const large = items.slice(0, LARGE.length);
  const small = items.slice(LARGE.length);
  for (const { id, height, text } of large) {
    expect(height, `${id}`).toBeGreaterThan(Math.max(...small.map((item) => item.height)));
    expect(text, `${id}`).toBeGreaterThan(Math.max(...small.map((item) => item.text)));
  }
  for (const { id, height } of small) expect(height, `${id}`).toBeGreaterThanOrEqual(44);
}

test("012 AC-5.1 the menu lists the same items in the same order, four of them large, the current one marked", async ({
  page,
}, testInfo) => {
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    await section(page, "NavDrawer").getByRole("button").click();
    const drawer = page.getByTestId("nav-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveCSS("background-color", await token(drawer, "--hero"));
    await expectSizedMenu(drawer);
    // The current one is marked for the eye and for screen readers.
    const current = drawer.locator('[aria-current="page"]');
    await expect(current).toHaveAttribute("data-nav-item", "today");
    await expect(current).toHaveCSS("background-color", await token(drawer, "--hero-foreground"));
    await expect(current).toHaveCSS("color", await token(drawer, "--hero"));
    // Everything is in the menu's own colours, the close button too.
    await expect(drawer.getByRole("button").first()).toHaveCSS(
      "color",
      await token(drawer, "--hero-foreground"),
    );
  }
});

test("012 AC-5.1 AC-5.2 the app's own menu and sidebar have the new sizes, and today's design has one size", async ({
  page,
  member,
}, testInfo) => {
  await openAsMember(page, member, "/");
  const menu = await openNavigation(page);
  if (designOf(testInfo) === "look") {
    await expectSizedMenu(menu);
    return;
  }
  const items = await itemsOf(menu);
  expect(items.map((item) => item.id)).toEqual([...LARGE, ...SMALL]);
  expect(new Set(items.map((item) => item.height)).size).toBe(1);
});

test("012 AC-5.2 the sidebar has the same items, with Add at its top", async ({
  page,
}, testInfo) => {
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    const sidebar = page.getByTestId("side-nav");
    await expectSizedMenu(sidebar);
    await expect(sidebar).toHaveCSS("background-color", await token(sidebar, "--hero"));
    const add = sidebar.getByTestId("quick-add-labelled");
    await expect(add).toHaveCSS("background-color", await token(sidebar, "--bright"));
    const first = sidebar.locator("a[data-nav-item]").first();
    expect((await add.boundingBox())!.y).toBeLessThan((await first.boundingBox())!.y);
  }
});

test("012 AC-5.3 the floating + is the look's bright colour, 64 px, and stays off the last row", async ({
  page,
}, testInfo) => {
  test.skip(isWide(page), "There's no floating button from 1024 px.");
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    await section(page, "QuickAddButton").getByRole("button").last().click();
    const plus = page.getByTestId("quick-add-floating");
    await expect(plus).toHaveCSS("background-color", await token(page.locator("body"), "--bright"));
    const body = page.getByTestId("page-body");
    await body.evaluate((element) => element.scrollIntoView({ block: "end" }));
    const box = (await plus.boundingBox())!;
    expect([box.width, box.height]).toEqual([64, 64]);
    const save = (await body.getByRole("button").last().boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(box.y);
  }
});

test("012 AC-5.4 every section is one tap away, with its full name, at 320 px", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const look of LOOKS) {
    await openGallery(page, testInfo, look);
    const bar = page.getByTestId("section-tabs");
    await bar.scrollIntoViewIfNeeded();
    const tabs = await bar.getByRole("link").all();
    expect(tabs).toHaveLength(5);
    // One row, each name whole; the current section starts in view, and is solid.
    const lines = await Promise.all(tabs.map(async (tab) => (await tab.boundingBox())!.y));
    expect(new Set(lines).size).toBe(1);
    const current = bar.locator('[aria-current="page"]');
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(current).toHaveCSS("background-color", await token(bar, "--accent"));
    for (const tab of tabs) {
      expect(await tab.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
      // One tap opens it: scrolled to, it's the thing under the finger.
      await tab.click();
      await expect(page).toHaveURL(new RegExp(`${await tab.getAttribute("href")}$`));
    }
  }
});
