import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

import { designOf } from "../helpers";

// Spec 006, T002: the frame's pieces in the component gallery (/dev/ui),
// at phone and computer size (research R11). No sign-in needed: the gallery's
// language switch is in its address.

function hebrewIn(testInfo: TestInfo): boolean {
  return testInfo.project.use.locale !== "en-US";
}

async function openGallery(page: Page, testInfo: TestInfo) {
  const response = await page.goto(`/dev/ui?lang=${hebrewIn(testInfo) ? "he" : "en"}`);
  expect(response?.status()).toBe(200);
}

const section = (page: Page, code: string) =>
  page.locator(`section[aria-labelledby="gallery-${code}"]`);

/** Whether the screen is computer-sized (from 1024 px), where floating pieces hide. */
function wide(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1024;
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error("not on screen");
  return found;
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0
  );
}

test.describe("006 frame pieces in the gallery", () => {
  test("006 AC-1.4 the drawer closes with escape, outside tap, close button, swipe and back", async ({
    page,
  }, testInfo) => {
    const hebrew = hebrewIn(testInfo);
    await openGallery(page, testInfo);
    const opener = section(page, "NavDrawer").getByRole("button", {
      name: hebrew ? "פתיחת התפריט" : "Open the menu",
    });
    const drawer = page.getByTestId("nav-drawer");
    const screen = page.viewportSize()!;
    const open = async () => {
      await opener.click();
      await expect(drawer).toBeVisible();
      // Wait for the slide to finish, so positions are final.
      await expect.poll(() => drawer.evaluate((element) => element.getAnimations().length)).toBe(0);
    };

    // It comes from the start edge: the right in Hebrew, the left in English,
    // at most 85% of the screen and 320 px wide, over a dimmed screen.
    await open();
    await expect(
      drawer.getByRole("navigation", { name: hebrew ? "ניווט ראשי" : "Main navigation" }),
    ).toBeVisible();
    const panel = await box(drawer);
    expect(panel.width).toBeLessThanOrEqual(Math.min(320, screen.width * 0.85) + 1);
    if (hebrew) expect(Math.round(panel.x + panel.width)).toBe(screen.width);
    else expect(Math.round(panel.x)).toBe(0);
    await expect(page.locator('[data-slot="sheet-overlay"]')).toBeVisible();

    // Escape.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // A tap outside it, on the dimmed screen.
    await open();
    await page.mouse.click(hebrew ? 10 : screen.width - 10, screen.height / 2);
    await expect(drawer).toBeHidden();

    // The close button.
    await open();
    await drawer.getByRole("button", { name: hebrew ? "סגירה" : "Close" }).click();
    await expect(drawer).toBeHidden();

    // A short drag towards its edge springs back; a long one closes it.
    const towardsEdge = hebrew ? 1 : -1;
    const drag = async (distance: number, from: Locator) => {
      const start = await box(from);
      const x = start.x + start.width / 2;
      const y = start.y + start.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let step = 1; step <= 10; step += 1) {
        await page.mouse.move(x + (towardsEdge * distance * step) / 10, y);
      }
      await page.mouse.up();
    };
    // Also when it starts on a link, which the browser would drag by itself.
    const address = page.url();
    for (const from of [drawer.getByTestId("nav-house"), drawer.getByRole("link").last()]) {
      await open();
      await drag(40, from);
      await expect(drawer).toBeVisible();
      await expect.poll(async () => Math.round((await box(drawer)).x)).toBe(Math.round(panel.x));
      await drag(panel.width / 2, from);
      await expect(drawer).toBeHidden();
      expect(page.url()).toBe(address);
    }

    // The browser's back (the phone's back gesture) closes it and stays on the page.
    await open();
    await page.goBack();
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL(/\/dev\/ui/);
    // Closing it another way took its history entry away again: one back
    // now leaves the page, as it would have before the drawer opened.
    await open();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL(/\/dev\/ui/);

    // With reduced motion, it appears without sliding.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await opener.click();
    await expect(drawer).toBeVisible();
    expect(await drawer.evaluate((element) => getComputedStyle(element).animationName)).toBe(
      "none",
    );
  });

  test("006 AC-1.5 focus stays in the drawer and returns to the menu button", async ({
    page,
  }, testInfo) => {
    const hebrew = hebrewIn(testInfo);
    await openGallery(page, testInfo);
    const opener = section(page, "NavDrawer").getByRole("button", {
      name: hebrew ? "פתיחת התפריט" : "Open the menu",
    });
    await opener.focus();
    await page.keyboard.press("Enter");
    const drawer = page.getByTestId("nav-drawer");
    await expect(drawer).toBeVisible();

    // Focus starts on the current item.
    const current = drawer.getByRole("link", { name: hebrew ? "היום" : "Today" });
    await expect(current).toHaveAttribute("aria-current", "page");
    await expect(current).toBeFocused();

    // Tab and Shift+Tab never leave it.
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press(step % 3 === 2 ? "Shift+Tab" : "Tab");
      expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("006 AC-1.6 the quick-add button with no, one and several kinds", async ({
    page,
  }, testInfo) => {
    const hebrew = hebrewIn(testInfo);
    await openGallery(page, testInfo);
    const samples = page.getByTestId("quick-add-samples");

    // No kinds: nothing. One kind: a link straight to it. Three: a menu.
    await expect(samples.getByRole("link")).toHaveCount(1);
    await expect(samples.getByRole("button")).toHaveCount(1);
    const one = samples.getByRole("link", { name: hebrew ? "הוספת הוצאה" : "Add expense" });
    await expect(one).toHaveText(hebrew ? "הוצאה" : "Expense");
    await expect(one).toHaveAttribute("href", /#gallery-QuickAddButton$/);

    const several = samples.getByRole("button", { name: hebrew ? "הוספה" : "Add", exact: true });
    await expect(several).toHaveAttribute("aria-haspopup", "menu");
    await several.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText(
      hebrew ? ["הוצאה", "משימה", "אירוע"] : ["Expense", "Task", "Event"],
    );
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    // The floating one: a round button at the bottom end corner, on phones only.
    await section(page, "QuickAddButton")
      .getByRole("button", { name: hebrew ? "הצגת הכפתור הצף" : "Show the floating button" })
      .click();
    const floating = page.getByTestId("quick-add-floating");
    if (wide(page)) {
      await expect(floating).toBeHidden();
      return;
    }
    await expect(floating).toBeVisible();
    const screen = page.viewportSize()!;
    const round = await box(floating);
    // 56 px, and 64 px in the new look (spec 012).
    const size = designOf(testInfo) === "look" ? 64 : 56;
    expect(round.width).toBe(size);
    expect(round.height).toBe(size);
    expect(screen.height - (round.y + round.height)).toBeLessThan(40);
    if (hebrew) expect(round.x).toBeLessThan(40);
    else expect(screen.width - (round.x + round.width)).toBeLessThan(40);

    // It hides while a text field has focus (the keyboard is open), and comes back.
    const field = section(page, "PageBody").getByRole("textbox");
    await field.focus();
    await expect(floating).toBeHidden();
    await field.blur();
    await expect(floating).toBeVisible();
  });

  test("006 AC-1.7 the floating button leaves the last row and the save button visible", async ({
    page,
  }, testInfo) => {
    test.skip(wide(page), "There's no floating button from 1024 px.");
    const hebrew = hebrewIn(testInfo);
    await openGallery(page, testInfo);
    await section(page, "QuickAddButton")
      .getByRole("button", { name: hebrew ? "הצגת הכפתור הצף" : "Show the floating button" })
      .click();
    const floating = page.getByTestId("quick-add-floating");
    await expect(floating).toBeVisible();

    // Scrolled to the end of a screen's content: its last row and save button
    // sit above the floating button, not under it.
    const body = section(page, "PageBody").getByTestId("page-body");
    await body.evaluate((element) => element.scrollIntoView({ block: "end" }));
    const save = body.getByRole("button", { name: hebrew ? "שמירה" : "Save" });
    const lastRow = body.getByText(hebrew ? "השורה האחרונה" : "The last row");
    const plus = await box(floating);
    expect(overlaps(await box(save), plus)).toBe(false);
    expect(overlaps(await box(lastRow), plus)).toBe(false);
  });

  test("006 AC-3.2 an undo toast stays open while undoing and shows the outcome", async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    const hebrew = hebrewIn(testInfo);
    await openGallery(page, testInfo);
    await section(page, "Toast")
      .getByRole("button", { name: hebrew ? "הודעה עם ביטול איטי" : "Message with a slow Undo" })
      .click();
    const toast = page.locator('[data-slot="toast"]').last();
    await expect(toast).toContainText(hebrew ? "המשימה נמחקה" : "Task deleted");
    await toast.getByRole("button", { name: hebrew ? "ביטול" : "Undo" }).click();

    // It says it's undoing, and stays (the undo takes 10 seconds here).
    await expect(toast).toContainText(hebrew ? "מבטל…" : "Undoing…");
    await page.waitForTimeout(1500);
    await expect(toast).toContainText(hebrew ? "מבטל…" : "Undoing…");
    await expect(toast.getByRole("button")).toHaveCount(0);
    // Then the outcome, which closes after the usual time.
    await expect(toast).toContainText(hebrew ? "בוטל" : "Undone", { timeout: 12_000 });
    // A toast waits while the pointer rests on it (Radix); a finger lifts, a
    // mouse moves on. Without this, WebKit keeps it open under the mouse.
    await page.mouse.move(1, 1);
    await expect(toast).toBeHidden({ timeout: 10_000 });
  });

  test("006 AC-4.2 an avatar shows the full name on hover and long press", async ({
    page,
  }, testInfo) => {
    await openGallery(page, testInfo);
    const avatar = section(page, "Avatar").getByRole("img", { name: "דנה כהן" }).first();
    // Hovering on a computer shows its title: the full name.
    await expect(avatar).toHaveAttribute("title", "דנה כהן");

    // A half-second press on a phone shows it until the finger lifts.
    const { x, y, width, height } = await box(avatar);
    const at = {
      clientX: x + width / 2,
      clientY: y + height / 2,
      pointerType: "touch",
      isPrimary: true,
    };
    await avatar.dispatchEvent("pointerdown", at);
    const name = page.getByTestId("avatar-name");
    await expect(name).toHaveText("דנה כהן");
    await expect(name).toBeVisible();
    const bubble = await box(name);
    // Shown above the avatar, over its middle.
    expect(bubble.y + bubble.height).toBeLessThanOrEqual(y + 1);
    expect(Math.abs(bubble.x + bubble.width / 2 - (x + width / 2))).toBeLessThan(2);
    await avatar.dispatchEvent("pointerup", at);
    await expect(name).toBeHidden();

    // A short tap doesn't.
    await avatar.dispatchEvent("pointerdown", at);
    await page.waitForTimeout(200);
    await avatar.dispatchEvent("pointerup", at);
    await page.waitForTimeout(500);
    await expect(name).toBeHidden();
  });

  test("006 AC-5.2 the section bar never wraps and scrolls the current section into view", async ({
    page,
  }, testInfo) => {
    const hebrew = hebrewIn(testInfo);
    await openGallery(page, testInfo);
    const bar = page.getByTestId("section-tabs");
    await bar.scrollIntoViewIfNeeded();
    const tabs = bar.getByRole("link");
    await expect(tabs).toHaveCount(5);
    const current = bar.locator('[aria-current="page"]');
    await expect(current).toHaveText(hebrew ? "תגיות" : "Tags");

    // One line: every section's top is the same.
    const tops = await tabs.evaluateAll((links) =>
      links.map((link) => Math.round(link.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(1);
    // Each is at least 44 × 44.
    for (const tab of await tabs.all()) {
      const { width, height } = await box(tab);
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }

    // The current one is fully in view inside the bar.
    const barBox = await box(bar);
    const currentBox = await box(current);
    expect(currentBox.x).toBeGreaterThanOrEqual(barBox.x - 1);
    expect(currentBox.x + currentBox.width).toBeLessThanOrEqual(barBox.x + barBox.width + 1);

    const sizes = await bar.evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    if (sizes.scroll > sizes.client + 1) {
      // It scrolls sideways, and an edge fades where there's more.
      const fades = page.locator('[data-testid^="section-tabs-fade-"]:visible');
      await expect(fades).not.toHaveCount(0);
    }
    // On a computer every section fits.
    if (wide(page)) expect(sizes.scroll).toBeLessThanOrEqual(sizes.client + 1);
    // On a narrow phone (320 px) it doesn't fit, scrolls, and still marks the current one.
    if (!wide(page)) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.reload();
      await bar.scrollIntoViewIfNeeded();
      const narrow = await bar.evaluate((element) => ({
        scroll: element.scrollWidth,
        client: element.clientWidth,
      }));
      expect(narrow.scroll).toBeGreaterThan(narrow.client);
      const tops320 = await tabs.evaluateAll((links) =>
        links.map((link) => Math.round(link.getBoundingClientRect().top)),
      );
      expect(new Set(tops320).size).toBe(1);
      const narrowBar = await box(bar);
      const narrowCurrent = await box(current);
      expect(narrowCurrent.x).toBeGreaterThanOrEqual(narrowBar.x - 1);
      expect(narrowCurrent.x + narrowCurrent.width).toBeLessThanOrEqual(
        narrowBar.x + narrowBar.width + 1,
      );
      await expect(page.locator('[data-testid^="section-tabs-fade-"]:visible')).not.toHaveCount(0);
    }
  });
});
