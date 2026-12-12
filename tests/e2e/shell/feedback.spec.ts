import type { Locator, Page } from "@playwright/test";

import en from "../../../messages/en.json" with { type: "json" };
import he from "../../../messages/he.json" with { type: "json" };
import { addKidTo, expect, houseOfTwo, slowNetwork, test, type E2eNewcomer } from "../fixtures";
import { isHebrew, isWide, signInWithForm } from "../helpers";
import { moneyHouse, seededExpensePath } from "./money-screens";

// Spec 006, T005 (AC-3.1, AC-3.2): on a slow connection, every tap shows it's
// working within a tenth of a second. Every request is held for 2 seconds
// (`slowNetwork`), and the page itself times the tap and the first sign of
// work, so Playwright's own pace doesn't count.

const DELAY_MS = 2000;
const WITHIN_MS = 100;

type Messages = typeof en;

function messagesFor(locale: string | undefined): Messages {
  return isHebrew(locale) ? (he as Messages) : en;
}

async function signIn(page: Page, who: E2eNewcomer, path = "/") {
  await page.goto(`/sign-in?next=${encodeURIComponent(path)}`);
  await signInWithForm(page, who.email, who.password);
  await page.waitForURL((url) => url.pathname === path);
}

/** Opens a screen and waits until its scripts run, so a tap isn't lost. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/**
 * Starts timing in the page: the time of the next click, and the first time
 * after it that something matching `selector` is on the page.
 */
async function startTiming(page: Page, selector: string) {
  await page.evaluate((watched) => {
    const timing = { pressAt: 0, shownAt: 0 };
    (window as unknown as { homiTiming: typeof timing }).homiTiming = timing;
    document.addEventListener(
      "click",
      () => {
        if (!timing.pressAt) timing.pressAt = performance.now();
      },
      { capture: true, once: true },
    );
    const check = () => {
      if (timing.pressAt && !timing.shownAt && document.querySelector(watched)) {
        timing.shownAt = performance.now();
      }
    };
    new MutationObserver(check).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  }, selector);
}

/** How long after the click the watched thing appeared. */
async function shownAfter(page: Page): Promise<number> {
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { homiTiming: { shownAt: number } }).homiTiming.shownAt,
      ),
    )
    .toBeGreaterThan(0);
  return page.evaluate(() => {
    const timing = (window as unknown as { homiTiming: { pressAt: number; shownAt: number } })
      .homiTiming;
    return timing.shownAt - timing.pressAt;
  });
}

/** Server actions the page sends (Next.js marks them with a `next-action` header). */
function countActions(page: Page) {
  const counter = { sent: 0, open: 0 };
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      counter.sent += 1;
      counter.open += 1;
    }
  });
  const done = (request: import("@playwright/test").Request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) counter.open -= 1;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return counter;
}

/**
 * Presses `press` on a slow connection and checks that within 100 ms a button
 * shows its spinner (`aria-busy`), that `busy` is that button, and that
 * pressing again sends nothing more.
 */
async function pressOnce(
  page: Page,
  counter: { sent: number; open: number },
  where: string,
  press: Locator,
  busy: Locator = press,
) {
  await startTiming(page, '[aria-busy="true"]');
  const stop = await slowNetwork(page, DELAY_MS);
  const before = counter.sent;
  await press.click();
  expect(await shownAfter(page), where).toBeLessThan(WITHIN_MS);
  await expect(busy, where).toHaveAttribute("aria-busy", "true");
  await expect(busy, where).toBeDisabled();
  // A second press while it's busy sends nothing.
  await busy.click({ force: true }).catch(() => undefined);
  await page.waitForTimeout(200);
  expect(counter.sent - before, where).toBe(1);
  await stop();
  await expect.poll(() => counter.open, { message: where, timeout: 15_000 }).toBe(0);
}

/** The submit button of the form holding an input of this name. */
function submitOf(page: Page, inputName: string): Locator {
  return page
    .locator("form")
    .filter({ has: page.locator(`[name="${inputName}"]`) })
    .locator('button[type="submit"]');
}

test.describe("006 feedback on a slow connection", () => {
  test("006 AC-3.1 a tapped navigation item is marked within 100 ms on a slow network", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const t = messagesFor(testInfo.project.use.locale);
    await houseOfTwo(
      "בית הניווט",
      newcomer,
      outsider,
      isHebrew(testInfo.project.use.locale) ? "he" : "en",
    );
    await signIn(page, newcomer);
    await page.waitForLoadState("networkidle");

    for (const { id, name, title } of [
      { id: "members", name: t.navigation.members, title: t.members.title },
      { id: "profile", name: t.navigation.profile, title: t.profile.title },
    ]) {
      let navigation: Locator;
      if (isWide(page)) navigation = page.getByTestId("side-nav");
      else {
        await page.getByRole("button", { name: t.navigation.menu }).click();
        navigation = page.getByTestId("nav-drawer");
      }
      const item = navigation.getByRole("link", { name, exact: true });
      await expect(item).toBeVisible();
      // Marked current at once, in the drawer or sidebar.
      await startTiming(page, `[data-nav-item="${id}"][aria-current="page"]`);
      const stop = await slowNetwork(page, DELAY_MS);
      await item.click();
      expect(await shownAfter(page), `${id} marked`).toBeLessThan(WITHIN_MS);
      // And the loader shows, or the screen itself if it was already fetched.
      await expect(
        page
          .getByTestId("nav-pending")
          .or(page.locator("main [role='status']"))
          .or(page.getByRole("heading", { level: 1, name: title }))
          .first(),
      ).toBeVisible({ timeout: WITHIN_MS * 5 });
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({
        timeout: 15_000,
      });
      await stop();
      await page.waitForLoadState("networkidle");
    }
  });

  test("006 AC-3.1 every form's submit shows its spinner at once and can't be pressed twice", async ({
    page,
    browser,
    newcomer,
    outsider,
  }, testInfo) => {
    test.setTimeout(240_000);
    const locale = testInfo.project.use.locale;
    const t = messagesFor(locale);
    const houseName = "בית הטפסים האיטיים";
    const house = await houseOfTwo(houseName, newcomer, outsider, isHebrew(locale) ? "he" : "en");
    const kidId = await addKidTo(house.houseId, "Kid One");
    await signIn(page, newcomer);
    const counter = countActions(page);

    // Profile: name and photo, then a theme chip (the one already chosen).
    await open(page, "/profile");
    await pressOnce(page, counter, "profile", submitOf(page, "displayName"));
    await open(page, "/profile");
    await pressOnce(
      page,
      counter,
      "theme",
      page.locator('button[name="theme"][aria-pressed="true"]'),
    );

    // House settings.
    await open(page, "/settings/house");
    await pressOnce(page, counter, "house settings", submitOf(page, "name"));

    // Members: make an invite link, then cancel it.
    await open(page, "/members");
    await pressOnce(
      page,
      counter,
      "invite",
      page.getByRole("button", { name: t.setup.members.createInvite }),
    );
    await open(page, "/members");
    await pressOnce(page, counter, "cancel invite", submitOf(page, "inviteId"));

    // Add a kid; then change a kid, change the adult's role, remove the kid.
    await open(page, "/members/kids/new");
    await page.locator('input[name="displayName"]').fill("Kid Two");
    await pressOnce(page, counter, "add kid", submitOf(page, "displayName"));
    await open(page, `/members/${kidId}`);
    await pressOnce(page, counter, "edit kid", submitOf(page, "displayName"));
    await open(page, `/members/${house.adultId}`);
    await pressOnce(page, counter, "role", submitOf(page, "role"));
    await open(page, `/members/${kidId}`);
    const remove = page.getByRole("button", { name: t.members.remove });
    await remove.click();
    await pressOnce(
      page,
      counter,
      "remove member",
      page.getByRole("alertdialog").getByRole("button", { name: t.members.removeConfirm }),
      remove,
    );

    // Guided setup: you, a kid, and finishing the members step.
    await open(page, "/setup/you");
    await pressOnce(page, counter, "setup you", submitOf(page, "displayName"));
    await open(page, "/setup/members");
    await page.locator('input[name="displayName"]').fill("Kid Three");
    await pressOnce(page, counter, "setup kid", submitOf(page, "displayName"));
    await open(page, "/setup/members");
    await pressOnce(
      page,
      counter,
      "setup done",
      page.getByRole("button", { name: t.setup.members.done }),
    );

    // The other member leaves the house.
    const other = await browser.newPage({ viewport: page.viewportSize()!, locale });
    await signIn(other, outsider, "/profile");
    await other.waitForLoadState("networkidle");
    const otherCounter = countActions(other);
    const leave = other.getByRole("button", { name: t.profile.leaveButton });
    await leave.click();
    await pressOnce(
      other,
      otherCounter,
      "leave house",
      other.getByRole("alertdialog").getByRole("button", { name: t.profile.leaveConfirm }),
      leave,
    );
    await other.close();

    // Last, the admin deletes the house.
    await open(page, "/settings/house");
    await page.locator('input[name="typedName"]').fill(houseName);
    await pressOnce(page, counter, "delete house", submitOf(page, "typedName"));
  });

  test("006 AC-3.2 undo stays and says undoing on a slow network", async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const hebrew = isHebrew(testInfo.project.use.locale);
    await page.goto(`/dev/ui?lang=${hebrew ? "he" : "en"}`);
    await page.waitForLoadState("networkidle");
    const stop = await slowNetwork(page, DELAY_MS);
    await page
      .getByRole("button", { name: hebrew ? "הודעה עם ביטול איטי" : "Message with a slow Undo" })
      .click();
    const toast = page.locator('[data-slot="toast"]').last();
    await startTiming(page, '[data-testid="toast-pending"]');
    await toast.getByRole("button", { name: hebrew ? "ביטול" : "Undo" }).click();
    expect(await shownAfter(page)).toBeLessThan(WITHIN_MS);
    await expect(toast).toContainText(hebrew ? "מבטל…" : "Undoing…");
    // The gallery's undo takes 10 seconds: past the toast's own 8, it's still there.
    await page.waitForTimeout(9000);
    await expect(toast).toContainText(hebrew ? "מבטל…" : "Undoing…");
    await expect(toast).toContainText(hebrew ? "בוטל" : "Undone", { timeout: 5000 });
    // A toast waits while the pointer rests on it (Radix); a finger lifts, a
    // mouse moves on. Without this, WebKit keeps it open under the mouse.
    await page.mouse.move(1, 1);
    // Then it closes after the usual time.
    await expect(toast).toBeHidden({ timeout: 10_000 });
    await stop();
  });
  test("006 AC-3.2 undoing a deleted expense shows progress and brings it back", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    test.setTimeout(60_000);
    const hebrew = isHebrew(testInfo.project.use.locale);
    const house = await moneyHouse("בית הביטול", newcomer, outsider, hebrew ? "he" : "en");
    const expense = seededExpensePath(house);
    await signIn(page, newcomer, expense);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: hebrew ? "מחיקת ההוצאה" : "Delete expense" }).click();
    await page.waitForURL((url) => url.pathname === "/money");
    const row = page
      .locator('[aria-labelledby="month-expenses"]')
      .getByRole("listitem")
      .filter({ hasText: "Weekly shop" });
    await expect(row).toHaveCount(0);
    // Marks this page: a reload would lose it.
    await page.evaluate(() => ((window as unknown as { homiStay: boolean }).homiStay = true));

    const stop = await slowNetwork(page, DELAY_MS);
    const toast = page.locator('[data-slot="toast"]').last();
    await expect(toast).toContainText(hebrew ? "ההוצאה נמחקה" : "Expense deleted");
    await startTiming(page, '[data-testid="toast-pending"]');
    await toast.getByRole("button", { name: hebrew ? "ביטול" : "Undo" }).click();
    expect(await shownAfter(page)).toBeLessThan(WITHIN_MS);
    await expect(toast).toContainText(hebrew ? "מבטל…" : "Undoing…");
    // Then done, and the expense is back on this screen without a reload.
    await expect(toast).toContainText(hebrew ? "ההוצאה הוחזרה" : "Expense restored", {
      timeout: 15_000,
    });
    // Already back when the message says so: well within one held request (2 s).
    await expect(row).toHaveCount(1, { timeout: 500 });
    expect(await page.evaluate(() => (window as unknown as { homiStay?: boolean }).homiStay)).toBe(
      true,
    );
    await stop();
  });
});
