import type { Page } from "@playwright/test";

import { addKidTo, expect, houseOfTwo, test, type E2eHouse, type E2eNewcomer } from "../fixtures";
import { isHebrew, signInWithForm } from "../helpers";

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
        const where = `${path} at ${width}`;
        // No sideways scrolling.
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, where).toBeLessThanOrEqual(width);
        // Every control is on the screen, not cut at a side.
        const outside = await page.evaluate((screenWidth) => {
          const controls = document.querySelectorAll(
            "main a, main button, main input, main select, main textarea, main label",
          );
          return [...controls]
            .filter((element) => {
              const box = element.getBoundingClientRect();
              if (box.width === 0 || box.height === 0) return false;
              return box.left < -1 || box.right > screenWidth + 1;
            })
            .map((element) => element.outerHTML.slice(0, 80));
        }, width);
        expect(outside, where).toEqual([]);
        // The top bar, sidebar and content don't overlap.
        if (path.startsWith("/setup")) continue;
        const body = (await page.getByTestId("page-body").boundingBox())!;
        const bar = (await page.locator("header").first().boundingBox())!;
        expect(body.y, where).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
        if (width >= 1024) {
          const sidebar = (await page.getByTestId("side-nav").boundingBox())!;
          const apart =
            body.x >= sidebar.x + sidebar.width - 1 || body.x + body.width <= sidebar.x + 1;
          expect(apart, where).toBe(true);
        }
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
