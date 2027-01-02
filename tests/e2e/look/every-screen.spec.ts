import type { Page, TestInfo } from "@playwright/test";

import type { LookId } from "../../../src/ui/looks";
import { lookBackgrounds } from "../../../src/ui/theme";
import { expect, setLookOf, test } from "../fixtures";
import { designOf, isHebrew, rgb, signInTo } from "../helpers";
import {
  DEVELOPER_ROUTES,
  houseWithScreens,
  NO_HOUSE_ADDRESSES,
  open,
  routesInTheApp,
  VISITOR_ADDRESSES,
} from "./addresses";

// Spec 012, T014: a walk through every page there is, in both looks, light and
// dark, at the narrowest phone width. Fails on anything left of today's design.

// Some seventy screens, which takes a phone longer than the usual 30 seconds.
test.describe.configure({ timeout: 240_000 });

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const skipsToday = (testInfo: TestInfo) =>
  test.skip(designOf(testInfo) === "current", "Today's design is spec 001's own.");

/** The narrowest phone Homi is made for. */
const NARROW = { width: 320, height: 740 };
const MODES = ["light", "dark"] as const;
/** White cards in light mode; each look's own `--card` in dark (contracts/look.md). */
const CARDS: Record<LookId, Record<(typeof MODES)[number], string>> = {
  ocean: { light: "#ffffff", dark: "#0f222c" },
  night: { light: "#ffffff", dark: "#171930" },
};

/** What's wrong with the screen that's open, in words; nothing when it's in the look. */
async function problemsOn(page: Page, look: LookId): Promise<string[]> {
  const problems: string[] = [];
  for (const mode of MODES) {
    await page.emulateMedia({ colorScheme: mode });
    const wanted = {
      look,
      background: rgb(lookBackgrounds[look][mode]),
      card: rgb(CARDS[look][mode]),
      width: NARROW.width,
    };
    const found = await page.evaluate((expected) => {
      const wrong: string[] = [];
      const style = (element: Element) => getComputedStyle(element);
      const shown = (selector: string) =>
        [...document.querySelectorAll(selector)].filter(
          (element) => element.getClientRects().length > 0,
        );
      const name = (element: Element) =>
        `<${element.tagName.toLowerCase()}> "${(element.textContent ?? "").trim().slice(0, 40)}"`;
      const clear = (colour: string) => colour === "rgba(0, 0, 0, 0)";

      const html = document.documentElement;
      if (html.dataset.look !== expected.look) wrong.push(`data-look is ${html.dataset.look}`);
      if (html.dataset.palette) wrong.push("it still has an accent palette");
      const background = style(document.body).backgroundColor;
      if (background !== expected.background) wrong.push(`the page is ${background}`);

      // Every element with words of its own, and every field.
      const written = shown("body *").filter(
        (element) =>
          element.matches("input, select, textarea") ||
          [...element.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
          ),
      );
      if (written.length === 0) wrong.push("no words on it");
      for (const element of written) {
        const font = style(element).fontFamily;
        if (!/^["']?Google Sans/.test(font)) wrong.push(`${name(element)} is in ${font}`);
      }

      for (const card of shown('main [data-slot="card"]')) {
        const { backgroundColor, borderStartStartRadius, borderTopColor, borderTopWidth } =
          style(card);
        if (backgroundColor !== expected.card) wrong.push(`card ${name(card)} ${backgroundColor}`);
        if (parseFloat(borderStartStartRadius) !== 28) wrong.push(`card ${name(card)} corners`);
        if (parseFloat(borderTopWidth) > 0 && !clear(borderTopColor)) {
          wrong.push(`card ${name(card)} has an outline`);
        }
      }
      // Rows are separated by space, never by a line.
      for (const row of shown("main li")) {
        const { borderTopWidth, borderTopColor, borderBottomWidth, borderBottomColor } = style(row);
        if (
          (parseFloat(borderTopWidth) > 0 && !clear(borderTopColor)) ||
          (parseFloat(borderBottomWidth) > 0 && !clear(borderBottomColor))
        ) {
          wrong.push(`row ${name(row)} has a line`);
        }
      }
      for (const each of shown('main form, main [data-slot="card"]')) {
        const solid = [...each.querySelectorAll('[data-variant="default"]')].filter(
          (button) => button.getClientRects().length > 0,
        );
        if (solid.length > 1) wrong.push(`${solid.length} solid buttons: ${solid.map(name)}`);
      }
      // Not innerWidth: on a phone it grows with a page that's too wide.
      const sideways = html.scrollWidth - expected.width;
      if (sideways > 0) wrong.push(`it scrolls ${sideways}px sideways`);
      return wrong;
    }, wanted);
    problems.push(...found.map((problem) => `${mode}: ${problem}`));
  }
  return problems;
}

/**
 * Opens each address and lists what's wrong with it, so one run shows
 * everything; and counts what it checked, so it can't pass by seeing nothing.
 */
async function walk(page: Page, addresses: string[], look: LookId) {
  const problems: string[] = [];
  const seen = { cards: 0, solid: 0, red: 0 };
  for (const address of addresses) {
    await open(page, address);
    seen.cards += await page.locator('main [data-slot="card"]:visible').count();
    seen.solid += await page.locator('main [data-variant="default"]:visible').count();
    seen.red += await page.locator('main [data-variant="destructive"]:visible').count();
    for (const problem of await problemsOn(page, look)) problems.push(`${address} ${problem}`);
  }
  return { problems, seen };
}

async function walkAsMember(
  page: Page,
  testInfo: TestInfo,
  look: LookId,
  people: Pick<Parameters<typeof houseWithScreens>, 0 | 1>,
) {
  const { houseId, addresses } = await houseWithScreens(people[0], people[1], languageOf(testInfo));
  // A page added to the app needs an address in ./addresses.ts.
  expect(
    [
      ...Object.keys(addresses),
      ...Object.keys(VISITOR_ADDRESSES),
      ...Object.keys(NO_HOUSE_ADDRESSES),
      ...DEVELOPER_ROUTES,
    ].sort(),
  ).toEqual(routesInTheApp());

  await setLookOf(houseId, look);
  await page.setViewportSize(NARROW);
  await signInTo(page, people[0], "/");
  const { problems, seen } = await walk(page, Object.values(addresses).flat(), look);
  expect(problems).toEqual([]);
  expect(seen.cards).toBeGreaterThan(40);
  // The rule isn't kept by having no buttons, and deleting is still red.
  expect(seen.solid).toBeGreaterThan(15);
  expect(seen.red).toBeGreaterThan(3);
}

test("012 AC-1.1 012 AC-1.3 012 AC-4.1 every page is in the new look and in Google Sans, in Ocean", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  await walkAsMember(page, testInfo, "ocean", [newcomer, outsider]);
});

test("012 AC-1.1 012 AC-1.3 012 AC-4.1 every page is in the new look and in Google Sans, in Night blue", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  await walkAsMember(page, testInfo, "night", [newcomer, outsider]);
});

test("012 AC-1.1 012 AC-1.6 every page for people without a house is in Ocean", async ({
  page,
  newcomer,
}, testInfo) => {
  skipsToday(testInfo);
  await page.setViewportSize(NARROW);
  const visitors = await walk(page, Object.values(VISITOR_ADDRESSES), "ocean");
  await signInTo(page, newcomer, "/no-house");
  const withoutHouse = await walk(page, Object.values(NO_HOUSE_ADDRESSES), "ocean");
  expect([...visitors.problems, ...withoutHouse.problems]).toEqual([]);
});

test("012 AC-1.1 the export screen is in the new look at every step", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  const language = languageOf(testInfo);
  await houseWithScreens(newcomer, outsider, language);
  await page.setViewportSize(NARROW);
  await signInTo(page, newcomer, "/money/export");
  // The fake Google (scripts/fake-google.ts), with an account of this test's own.
  await page.locator('a[href="/google/connect"]').click();
  await page.getByLabel("Google account").fill(`drive-${crypto.randomUUID()}@example.com`);
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL("**/money/export");
  const exportNow = page.getByRole("button", {
    name: language === "he" ? "ייצוא עכשיו" : "Export now",
  });
  await expect(exportNow).toBeVisible();
  expect(await problemsOn(page, "ocean")).toEqual([]);

  await exportNow.click();
  await expect(
    page.getByText(language === "he" ? "הגיליון שלכם מוכן." : "Your spreadsheet is ready."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("checkbox")).toBeVisible();
  expect(await problemsOn(page, "ocean")).toEqual([]);
});

test("012 AC-1.1 the import's screens are in the new look at every step", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  await houseWithScreens(newcomer, outsider, languageOf(testInfo));
  await page.setViewportSize(NARROW);
  // The fake Google, with a spreadsheet and an account of this test's own.
  const id = crypto.randomUUID();
  const sheet = { title: `Old money ${id}`, account: `look-${id}@example.com` };
  const inGoogle = async (form: Record<string, string>) =>
    expect((await page.request.post("http://127.0.0.1:3102/control", { form })).ok()).toBe(true);
  await inGoogle({ sample: "1", ...sheet });
  await signInTo(page, newcomer, "/money/import");

  const choose = page.locator('a[href="/google/connect?for=import"]');
  await choose.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL("**/money/import?connect=cancelled");
  await expect(choose).toBeVisible();
  expect(await problemsOn(page, "ocean")).toEqual([]);

  await choose.click();
  await page.getByLabel(sheet.title).check();
  await page.getByRole("button", { name: "Choose" }).click();
  await page.waitForURL("**/money/import/new");
  await expect(page.getByRole("heading", { name: sheet.title })).toBeVisible();
  expect(await problemsOn(page, "ocean")).toEqual([]);

  // Google doesn't answer: the message, with Try again.
  await inGoogle({ account: sheet.account, accountMode: "failing" });
  await page.reload();
  await expect(page.locator('a[href="/money/import/new"]')).toBeVisible();
  expect(await problemsOn(page, "ocean")).toEqual([]);
});

test("012 AC-1.1 the Google Calendar screen is in the new look at every step", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  skipsToday(testInfo);
  const hebrew = languageOf(testInfo) === "he";
  await houseWithScreens(newcomer, outsider, languageOf(testInfo));
  await page.setViewportSize(NARROW);
  await signInTo(page, newcomer, "/profile/google-calendar");
  await page.locator('a[href="/google/connect?for=calendar"]').click();
  await page.getByLabel("Google account").fill(`look-${crypto.randomUUID()}@example.com`);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByText(hebrew ? /והוא הצליח/ : /It worked/)).toBeVisible({
    timeout: 30_000,
  });
  expect(await problemsOn(page, "ocean")).toEqual([]);

  await page
    .getByRole("button", { name: hebrew ? "ניתוק Google Calendar" : "Disconnect Google Calendar" })
    .click();
  await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toBeVisible();
  expect(await problemsOn(page, "ocean")).toEqual([]);
});
