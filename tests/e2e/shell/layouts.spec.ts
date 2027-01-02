import type { Locator, Page } from "@playwright/test";

import {
  addDocumentTo,
  addKidTo,
  addTaskTo,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "../fixtures";
import { isHebrew, signInWithForm } from "../helpers";
import { dayIn } from "../house-clock";
import { moneyHouse, moneyScreensOf, seededExpensePath } from "./money-screens";

// Spec 006, T004: the screens at phone and computer widths (AC-2.2–AC-2.5,
// AC-2.7, AC-4.1). Each test makes its own house of two: the newcomer is its
// admin, the outsider an adult. Phone projects check 320 and 390 px; desktop
// projects check 1024, 1280 and 1440 px.

const PHONE_WIDTHS = [320, 390];
const COMPUTER_WIDTHS = [1024, 1280, 1440];
const HEIGHT = 900;

function widthsFor(page: Page): number[] {
  return (page.viewportSize()?.width ?? 0) >= 1024 ? COMPUTER_WIDTHS : PHONE_WIDTHS;
}

function language(locale: string | undefined): "he" | "en" {
  return isHebrew(locale) ? "he" : "en";
}

async function signIn(page: Page, who: E2eNewcomer, path = "/") {
  await page.goto(`/sign-in?next=${encodeURIComponent(path)}`);
  await signInWithForm(page, who.email, who.password);
  await page.waitForURL((url) => url.pathname === path);
}

/** Every framed screen, and the setup step, for the house's admin. */
function screensOf(house: E2eHouse) {
  return [
    "/",
    "/members",
    "/profile",
    "/settings/house",
    "/members/kids/new",
    `/members/${house.adultId}`,
    "/setup/you",
  ];
}

/** Waits for the screen's content: the page body, or setup's centred card. */
async function screenReady(page: Page, path: string) {
  const content = path.startsWith("/setup")
    ? page.getByTestId("centered-card")
    : page.getByTestId("page-body");
  await expect(content, path).toBeVisible();
}

/** No sideways scrolling, every control on the screen, and no overlap (AC-2.7). */
async function expectNoOverflow(page: Page, path: string, width: number) {
  const where = `${path} at ${width}`;
  // No sideways scrolling.
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth, where).toBeLessThanOrEqual(width);
  // Every control is on the screen, not cut at a side.
  const outside = await page.evaluate((screenWidth) => {
    const controls = document.querySelectorAll(
      "main a, main button, main input, main select, main textarea, main label, main [data-testid='section-tabs']",
    );
    return [...controls]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return false;
        // A section bar scrolls sideways on purpose; the bar itself is checked.
        if (element.matches("[data-testid='section-tabs'] *")) return false;
        // Radix's hidden form inputs, never seen or reached.
        if (element.closest('[aria-hidden="true"]')) return false;
        return box.left < -1 || box.right > screenWidth + 1;
      })
      .map((element) => element.outerHTML.slice(0, 80));
  }, width);
  expect(outside, where).toEqual([]);
  // The top bar, sidebar and content don't overlap.
  if (path.startsWith("/setup")) return;
  const body = (await page.getByTestId("page-body").boundingBox())!;
  const bar = (await page.locator("header").first().boundingBox())!;
  expect(body.y, where).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  if (width >= 1024) {
    const sidebar = (await page.getByTestId("side-nav").boundingBox())!;
    const apart = body.x >= sidebar.x + sidebar.width - 1 || body.x + body.width <= sidebar.x + 1;
    expect(apart, where).toBe(true);
  }
}

test.describe("006 wide layouts", () => {
  test("006 AC-2.2 content is at most 1200 px beside the sidebar", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const house = await houseOfTwo(
      "בית הרוחב",
      newcomer,
      outsider,
      language(testInfo.project.use.locale),
    );
    await signIn(page, newcomer);
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const path of screensOf(house).filter((path) => !path.startsWith("/setup"))) {
        await page.goto(path);
        await screenReady(page, path);
        const body = (await page.getByTestId("page-body").boundingBox())!;
        expect(body.width, `${path} at ${width}`).toBeLessThanOrEqual(1200);
        if (width < 1024) continue;
        // Beside the sidebar, never under it, and centred in the space left.
        const sidebar = (await page.getByTestId("side-nav").boundingBox())!;
        const spaceStart = sidebar.x < width / 2 ? sidebar.x + sidebar.width : 0;
        const spaceEnd = sidebar.x < width / 2 ? width : sidebar.x;
        expect(body.x, `${path} at ${width}`).toBeGreaterThanOrEqual(spaceStart - 1);
        expect(body.x + body.width, `${path} at ${width}`).toBeLessThanOrEqual(spaceEnd + 1);
        const before = body.x - spaceStart;
        const after = spaceEnd - (body.x + body.width);
        expect(Math.abs(before - after), `${path} at ${width}`).toBeLessThan(2);
      }
    }
  });

  test("006 AC-2.3 today's cards sit in two columns on computers", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    await houseOfTwo("בית העמודות", newcomer, outsider, language(testInfo.project.use.locale));
    const hebrew = isHebrew(testInfo.project.use.locale);
    await signIn(page, newcomer);
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      await page.goto("/");
      await screenReady(page, "/");
      // The setup checklist is the second card: a new house has steps left.
      await expect(page.getByTestId("columns-aside").getByRole("link").first()).toBeVisible();
      const main = (await page.getByTestId("columns-main").boundingBox())!;
      const aside = (await page.getByTestId("columns-aside").boundingBox())!;
      if (width >= 1024) {
        // Side by side, tops aligned: the house card, then the aside on the end side.
        expect(Math.abs(main.y - aside.y), `at ${width}`).toBeLessThan(2);
        if (hebrew) expect(aside.x + aside.width, `at ${width}`).toBeLessThanOrEqual(main.x + 1);
        else expect(aside.x, `at ${width}`).toBeGreaterThanOrEqual(main.x + main.width - 1);
        expect(main.width, `at ${width}`).toBeGreaterThan(aside.width);
      } else {
        // On phones, one column: the aside under the house card.
        expect(aside.y, `at ${width}`).toBeGreaterThanOrEqual(main.y + main.height - 1);
      }
    }
  });

  test("006 AC-2.4 members are rows with name and role on one line", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    await houseOfTwo("בית השורות", newcomer, outsider, language(testInfo.project.use.locale));
    await signIn(page, newcomer, "/members");
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      await page.goto("/members");
      await screenReady(page, "/members");
      const rows = page.getByTestId("member-row");
      await expect(rows).toHaveCount(2);
      await expect(rows.first().locator('[role="img"]')).toBeVisible();
      for (const row of await rows.all()) {
        // The avatar is hidden from screen readers (the name is beside it).
        const avatar = (await row.locator('[role="img"]').boundingBox())!;
        const label = (await row.getByTestId("member-label").boundingBox())!;
        // One line: the label sits beside the avatar, and the row is one line tall.
        expect(Math.abs(avatar.y + avatar.height / 2 - (label.y + label.height / 2))).toBeLessThan(
          4,
        );
        const lines = await row
          .getByTestId("member-label")
          .evaluate((element) => element.parentElement!.getClientRects().length);
        expect(lines).toBe(1);
        const box = (await row.boundingBox())!;
        expect(box.height, `row at ${width}`).toBeLessThan(64);
      }
    }
  });

  test("006 AC-2.5 forms are at most 640 px", async ({ page, newcomer, outsider }, testInfo) => {
    const house = await houseOfTwo(
      "בית הטפסים",
      newcomer,
      outsider,
      language(testInfo.project.use.locale),
    );
    await signIn(page, newcomer);
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const path of [
        "/profile",
        "/settings/house",
        "/members/kids/new",
        `/members/${house.adultId}`,
      ]) {
        await page.goto(path);
        await screenReady(page, path);
        const form = (await page.getByTestId("form-width").boundingBox())!;
        expect(form.width, `${path} at ${width}`).toBeLessThanOrEqual(640);
      }
      // Setup steps are in the centred card, narrower still.
      await page.goto("/setup/you");
      await screenReady(page, "/setup/you");
      const card = (await page.getByTestId("centered-card").boundingBox())!;
      expect(card.width, `/setup/you at ${width}`).toBeLessThanOrEqual(640);
    }
  });

  test("006 AC-2.7 no screen overflows or overlaps from 320 to 1440 px", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const house = await houseOfTwo(
      "בית עם שם ארוך מאוד מאוד שלא נגמר אף פעם",
      newcomer,
      outsider,
      language(testInfo.project.use.locale),
    );
    await signIn(page, newcomer);
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const path of screensOf(house)) {
        await page.goto(path);
        await screenReady(page, path);
        await expectNoOverflow(page, path, width);
      }
    }
  });

  test("006 AC-4.1 members show first names, or full names when they clash", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await houseOfTwo("בית השמות", newcomer, outsider, hebrew ? "he" : "en");
    // A kid who shares the admin's first name, and one who shares nobody's.
    const clash = hebrew ? "דנה ילדה" : "Dana Kid";
    const single = hebrew ? "נועם" : "Noam";
    await addKidTo(house.houseId, clash);
    await addKidTo(house.houseId, single);
    await signIn(page, newcomer, "/members");

    const labels = page.getByTestId("member-label");
    await expect(labels).toHaveCount(4);
    const you = hebrew ? `${house.adminName} (את/ה)` : `${house.adminName} (you)`;
    const adultFirst = house.adultName.split(" ")[0]!;
    // Without the invisible marks that keep a name's own direction (isolate()).
    const shown = (await labels.allInnerTexts()).map((text) =>
      text.replace(/[\u2066-\u2069]/g, ""),
    );
    expect(shown.sort()).toEqual([you, clash, single, adultFirst].sort());
    // The avatar keeps the full name, for hover and long press.
    await expect(page.getByTitle(house.adultName, { exact: true })).toHaveCount(1);
  });
});

// Spec 006, T007: money on the frame. Each test has a house of two with the
// seeded month of example money (scripts/seed-money.ts).
test.describe("006 money's layouts", () => {
  // Twenty money screens at two or three widths each.
  test.describe.configure({ timeout: 120_000 });

  test("006 AC-2.3 money's summary sits beside the list on computers", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse("בית הסיכום", newcomer, outsider, hebrew ? "he" : "en");
    await signIn(page, newcomer, "/money");
    const tag = (await moneyScreensOf(house)).find((screen) => /\/tags\/./.test(screen.path))!;
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const { path, asideFirst } of [
        { path: "/money", asideFirst: true },
        { path: tag.path, asideFirst: true },
      ]) {
        await page.goto(path);
        await screenReady(page, path);
        const where = `${path} at ${width}`;
        const main = (await page.getByTestId("columns-main").boundingBox())!;
        const aside = (await page.getByTestId("columns-aside").boundingBox())!;
        if (width >= 1024) {
          // Side by side, tops aligned, the summary on the end side.
          expect(Math.abs(main.y - aside.y), where).toBeLessThan(2);
          if (hebrew) expect(aside.x + aside.width, where).toBeLessThanOrEqual(main.x + 1);
          else expect(aside.x, where).toBeGreaterThanOrEqual(main.x + main.width - 1);
        } else if (asideFirst) {
          // On phones the totals come first, then the list.
          expect(main.y, where).toBeGreaterThanOrEqual(aside.y + aside.height - 1);
        } else {
          expect(aside.y, where).toBeGreaterThanOrEqual(main.y + main.height - 1);
        }
      }
      // The month: totals, must or nice, by category and bills waiting are the summary.
      await page.goto("/money");
      const aside = page.getByTestId("columns-aside");
      for (const id of ["must-or-nice", "by-category"]) {
        await expect(aside.locator(`[aria-labelledby="${id}"]`), `at ${width}`).toBeVisible();
      }
      await expect(
        page.getByTestId("columns-main").locator('[aria-labelledby="month-expenses"]'),
      ).toBeVisible();
    }
  });

  test("006 AC-2.4 money's management lists are rows", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse("בית הרשימות", newcomer, outsider, hebrew ? "he" : "en");
    // Something in "Deleted": an expense deleted the way a person does it.
    const expense = seededExpensePath(house);
    await signIn(page, newcomer, expense);
    await page.getByRole("button", { name: hebrew ? "מחיקת ההוצאה" : "Delete expense" }).click();
    await page.waitForURL((url) => url.pathname === "/money");

    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const path of [
        "/money/bills",
        "/money/income",
        "/money/tags",
        "/money/settings/categories",
        "/money/settings/stores",
        "/money/settings/deleted",
      ]) {
        await page.goto(path);
        await screenReady(page, path);
        // The screen's own lists, not the section bar or the bills' chart.
        const rows = page
          .getByTestId("page-body")
          .locator('ul:not([data-testid="section-tabs"]) > li:not([data-slice]), ol > li');
        await expect(rows.first(), path).toBeVisible();
        if (width < 1024) continue;
        // One row per item, using the width: its facts on one or two short lines.
        const body = (await page.getByTestId("page-body").boundingBox())!;
        for (const row of await rows.all()) {
          const box = (await row.boundingBox())!;
          if (box.height === 0) continue;
          // Stores and deleted items are cards (a rename field, a Restore
          // button): one line of controls inside the card's padding.
          // Bills share the width with their chart (2027-01-02), so at 1024 px
          // a row's chip may go onto a third line.
          const beside = path === "/money/bills" && width === 1024;
          const most = /\/(stores|deleted)$/.test(path) ? 128 : beside ? 104 : 80;
          expect(box.height, `${path} at ${width}`).toBeLessThan(most);
          expect(box.width, `${path} at ${width}`).toBeGreaterThan(Math.min(body.width, 640) / 2);
        }
      }
    }
  });

  test("006 AC-2.5 money's forms are at most 640 px", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse("בית טפסי הכסף", newcomer, outsider, hebrew ? "he" : "en");
    await signIn(page, newcomer, "/money");
    const forms = (await moneyScreensOf(house)).filter((screen) => screen.form);
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const { path } of forms) {
        await page.goto(path);
        await screenReady(page, path);
        const form = (await page.getByTestId("form-width").boundingBox())!;
        expect(form.width, `${path} at ${width}`).toBeLessThanOrEqual(640);
      }
      // The Money basics setup step is in the centred card.
      await page.goto("/setup/money");
      await screenReady(page, "/setup/money");
      const card = (await page.getByTestId("centered-card").boundingBox())!;
      expect(card.width, `/setup/money at ${width}`).toBeLessThanOrEqual(640);
    }
  });

  test("006 AC-2.7 no money screen overflows from 320 to 1440 px", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse(
      "בית עם שם ארוך מאוד מאוד של כסף שלא נגמר",
      newcomer,
      outsider,
      hebrew ? "he" : "en",
    );
    await signIn(page, newcomer, "/money");
    const paths = [...(await moneyScreensOf(house)).map((screen) => screen.path), "/setup/money"];
    for (const width of widthsFor(page)) {
      await page.setViewportSize({ width, height: HEIGHT });
      for (const path of paths) {
        await page.goto(path);
        await screenReady(page, path);
        await expectNoOverflow(page, path, width);
      }
    }
  });

  test("2027-01-02 a hovered row keeps its chips and icon visible, on Money and on Today", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("desktop"), "Phones have no pointer to hover.");
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse("בית הריחוף", newcomer, outsider, hebrew ? "he" : "en");
    await addTaskTo(house.houseId, {
      title: "Overdue task",
      dueOn: "2026-01-01",
      status: "accepted",
      assigneeId: house.adminId,
    });
    await addDocumentTo(house.houseId, {
      name: "Home insurance",
      type: "insurance",
      expiresOn: dayIn(10),
    });
    const fill = (target: Locator) =>
      target.evaluate((element) => getComputedStyle(element).backgroundColor);
    const seen: string[] = [];
    await signIn(page, newcomer, "/money");
    for (const [path, name] of [
      ["/money", "Falafel"],
      ["/", "Overdue task"],
      ["/", "Home insurance"],
    ] as const) {
      await page.goto(path);
      await screenReady(page, path);
      const row = page.getByTestId("page-body").getByRole("link").filter({ hasText: name }).first();
      const atRest = await fill(row);
      await row.hover();
      await expect.poll(() => fill(row), name).not.toBe(atRest);
      const hovered = await fill(row);
      seen.push(hovered);
      const inside = await row
        .locator("span")
        .evaluateAll((spans) => spans.map((span) => getComputedStyle(span).backgroundColor));
      expect(inside, name).not.toContain(hovered);
    }
    // The same colour everywhere.
    expect(new Set(seen).size).toBe(1);
  });

  test("006 AC-4.1 money rows show the payer's first name", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse("בית המשלמים", newcomer, outsider, hebrew ? "he" : "en");
    await signIn(page, newcomer, "/money");
    const list = page.locator('[aria-labelledby="month-expenses"]');
    // The seeded falafel was paid by the adult, the weekly shop by the admin.
    const falafel = list.getByRole("listitem").filter({ hasText: "Falafel" });
    const shop = list.getByRole("listitem").filter({ hasText: "Weekly shop" });
    const firstName = (name: string) => name.split(" ")[0]!;
    // Without the invisible marks that keep a name's own direction.
    const label = async (row: typeof falafel) =>
      (await row.getByTestId("money-row-person").innerText()).replace(/[⁦-⁩]/g, "");
    expect(await label(falafel)).toBe(firstName(house.adultName));
    expect(await label(shop)).toBe(firstName(house.adminName));
    // The avatar keeps the full name, for hover and screen readers.
    await expect(falafel.getByTitle(house.adultName, { exact: true })).toBeVisible();
  });
});
