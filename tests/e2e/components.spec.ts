import type { Locator } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openAsMember, watchCspViolations } from "./helpers";

// Spec 001, T011: the first components in the /dev/ui gallery. Tests that
// depend on the language sign in a member in the project's language
// (he → right-to-left, en → left-to-right); signed out, the gallery is Hebrew.

// Tailwind mirrors with the CSS `scale` property: "-1 1" is flipped left-to-right.
const MIRRORED = "-1 1";

test("AC-3.2 directional icons point the reading way", async ({ page, member }, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  await openAsMember(page, member, "/dev/ui");
  const backArrow = page.getByRole("button", { name: hebrew ? "חזרה" : "Back" }).locator("svg");
  const nextArrow = page.getByRole("button", { name: hebrew ? "הבא" : "Next" }).locator("svg");
  for (const arrow of [backArrow, nextArrow]) {
    const scale = await arrow.evaluate((el) => getComputedStyle(el).scale);
    if (hebrew) expect(scale).toBe(MIRRORED);
    else expect(scale).not.toBe(MIRRORED);
  }
  // In right-to-left the back button's icon sits at its right-hand (start) edge.
  const button = await page.getByRole("button", { name: hebrew ? "חזרה" : "Back" }).boundingBox();
  const icon = await backArrow.boundingBox();
  const iconCentre = (icon?.x ?? 0) + (icon?.width ?? 0) / 2;
  const buttonCentre = (button?.x ?? 0) + (button?.width ?? 0) / 2;
  expect(hebrew ? iconCentre > buttonCentre : iconCentre < buttonCentre).toBe(true);
});

test("AC-3.6 every button is reachable, named and at least 44 × 44", async ({ page }) => {
  await page.goto("/dev/ui");
  const buttons = page.getByRole("button");
  await expect(buttons).toHaveCount(14);
  for (const button of await buttons.all()) {
    const name = (await button.getAttribute("aria-label")) ?? (await button.innerText());
    expect(name.trim()).not.toBe("");
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  // With a mouse, every button that can be pressed shows the hand cursor.
  for (const button of await page.locator("button:not(:disabled):not([aria-busy='true'])").all()) {
    await expect(button).toHaveCSS("cursor", "pointer");
  }
  // Keyboard: Tab reaches the first button and it shows a focus ring.
  await page.keyboard.press("Tab");
  const focused = page.locator("button:focus-visible");
  await expect(focused).toHaveCount(1);
  await expect(focused).not.toHaveCSS("outline-style", "none");
});

test("AC-3.7 avatars show initials on the member colour, in Hebrew and English", async ({
  page,
}) => {
  await page.goto("/dev/ui");
  const dana = page.getByRole("img", { name: "דנה כהן" }).first();
  const sam = page.getByRole("img", { name: "Sam Lee" }).first();
  await expect(dana).toHaveText("דכ");
  await expect(sam).toHaveText("SL");
  const background = (locator: typeof dana) =>
    locator.evaluate((el) => getComputedStyle(el.firstElementChild ?? el).backgroundColor);
  expect(await background(dana)).toBe("rgb(15, 118, 110)"); // member colour 6
  expect(await background(sam)).toBe("rgb(79, 70, 229)"); // member colour 9
  // The stack shows three and "+2", naming the other two for screen readers.
  await expect(page.getByRole("img", { name: "Yossi Ben, Avi" })).toHaveText("+2");
});

test("AC-3.6 the input is named by its label and described by its hint", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  await openAsMember(page, member, "/dev/ui");
  const amount = page.getByLabel(hebrew ? "סכום" : "Amount");
  await expect(amount).toBeVisible();
  await expect(amount).toHaveAccessibleDescription(hebrew ? "בשקלים" : "In shekels");
  const box = await amount.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test("AC-3.6 checkboxes are named by their label, toggled by tap or Space, and at least 44 × 44", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  await openAsMember(page, member, "/dev/ui");
  const milk = page.getByRole("checkbox", { name: hebrew ? "חלב" : "Milk" });
  const bread = page.getByRole("checkbox", { name: hebrew ? "לחם" : "Bread" });
  const eggs = page.getByRole("checkbox", { name: hebrew ? "ביצים" : "Eggs" });
  await expect(milk).toBeChecked();
  await expect(bread).not.toBeChecked();
  await expect(eggs).toBeDisabled();
  // With a mouse, the box and its label show the hand; a disabled one doesn't.
  await expect(milk).toHaveCSS("cursor", "pointer");
  await expect(page.getByText(hebrew ? "חלב" : "Milk", { exact: true })).toHaveCSS(
    "cursor",
    "pointer",
  );
  await expect(eggs).toHaveCSS("cursor", "not-allowed");

  // Tapping the label toggles the box.
  await page.getByText(hebrew ? "לחם" : "Bread", { exact: true }).click();
  await expect(bread).toBeChecked();
  // So does the box itself, and Space when it has keyboard focus.
  await milk.click();
  await expect(milk).not.toBeChecked();
  await milk.focus();
  await page.keyboard.press("Space");
  await expect(milk).toBeChecked();

  for (const [box, minimum] of [
    [milk, 44],
    [bread, 56],
  ] as const) {
    const size = await box.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(minimum);
    expect(size?.height).toBeGreaterThanOrEqual(minimum);
  }
  // A checked box uses the house accent colour.
  const drawn = milk.locator("span").first();
  await expect(drawn).toHaveClass(/bg-accent/);
});

test("the empty state shows what to do first, with its action", async ({ page }) => {
  await page.goto("/dev/ui");
  await expect(page.getByRole("heading", { name: "אין עדיין משימות" })).toBeVisible();
  await expect(page.getByText("אפשר להתחיל מהתור הבא לרופא.")).toBeVisible();
  await expect(page.getByRole("button", { name: "הוספת משימה" })).toBeVisible();
});

/** Whether keyboard focus is somewhere inside this element. */
async function holdsFocus(element: Locator): Promise<boolean> {
  return element.evaluate((node) => node.contains(document.activeElement));
}

test("AC-3.6 the bottom sheet keeps focus inside, closes on Escape and gives focus back", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  const violations = watchCspViolations(page);
  await openAsMember(page, member, "/dev/ui");
  // Only what opening the overlays adds counts here.
  await page.waitForLoadState("networkidle");
  violations.length = 0;
  const opener = page.getByRole("button", { name: hebrew ? "הוספה מהירה" : "Quick add" });
  await opener.click();

  const sheet = page.getByRole("dialog", { name: hebrew ? "משימה חדשה" : "New task" });
  await expect(sheet).toBeVisible();
  // AC-3.2: it reads the page's way, so the close button is at the end.
  await expect(sheet).toHaveAttribute("dir", hebrew ? "rtl" : "ltr");
  const title = await sheet.getByText(hebrew ? "משימה חדשה" : "New task").boundingBox();
  const close = await sheet.getByRole("button", { name: hebrew ? "סגירה" : "Close" }).boundingBox();
  if (hebrew) expect(close!.x).toBeLessThan(title!.x);
  else expect(close!.x).toBeGreaterThan(title!.x);
  // It rests on the bottom of the screen.
  await expect
    .poll(async () => {
      const box = await sheet.boundingBox();
      return Math.round(box!.y + box!.height);
    })
    .toBe(page.viewportSize()!.height);

  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press("Tab");
    expect(await holdsFocus(sheet), `after Tab ${step + 1}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();

  // The close button closes it too.
  await opener.click();
  await sheet.getByRole("button", { name: hebrew ? "סגירה" : "Close" }).click();
  await expect(sheet).toBeHidden();
  expect(violations).toEqual([]);
});

test("AC-3.6 dialogs start on Cancel, keep focus inside, close on Escape and give focus back", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  const violations = watchCspViolations(page);
  await openAsMember(page, member, "/dev/ui");
  // Only what opening the overlays adds counts here.
  await page.waitForLoadState("networkidle");
  violations.length = 0;

  const leaveOpener = page.getByRole("button", {
    name: hebrew ? "יציאה בלי לשמור" : "Leave without saving",
  });
  await leaveOpener.click();
  const leave = page.getByRole("alertdialog", {
    name: hebrew ? "לצאת בלי לשמור?" : "Leave without saving?",
  });
  await expect(leave).toBeVisible();
  await expect(leave).toHaveAttribute("dir", hebrew ? "rtl" : "ltr");
  await expect(leave).toHaveAccessibleDescription(
    hebrew ? "השינויים שעשית כאן יאבדו." : "The changes you made here will be lost.",
  );
  await expect(leave.getByRole("button", { name: hebrew ? "להישאר" : "Stay" })).toBeFocused();
  await expect(
    leave.getByRole("button", { name: hebrew ? "יציאה" : "Leave", exact: true }),
  ).toHaveAttribute("data-variant", "default");
  for (let step = 0; step < 4; step += 1) {
    await page.keyboard.press("Tab");
    expect(await holdsFocus(leave), `after Tab ${step + 1}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(leave).toBeHidden();
  await expect(leaveOpener).toBeFocused();

  // The danger dialog's confirm button uses the danger tone.
  const deleteOpener = page.getByRole("button", { name: hebrew ? "מחיקת משימה" : "Delete task" });
  await deleteOpener.click();
  const remove = page.getByRole("alertdialog", {
    name: hebrew ? "למחוק את המשימה?" : "Delete this task?",
  });
  await expect(remove.getByRole("button", { name: hebrew ? "ביטול" : "Cancel" })).toBeFocused();
  const confirm = remove.getByRole("button", { name: hebrew ? "מחיקה" : "Delete" });
  await expect(confirm).toHaveAttribute("data-variant", "destructive");
  const danger = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.className = "bg-danger";
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  await expect(confirm).toHaveCSS("background-color", danger);
  await page.keyboard.press("Escape");
  await expect(remove).toBeHidden();
  await expect(deleteOpener).toBeFocused();
  expect(violations).toEqual([]);
});

test("AC-3.6 toasts show each tone, and Undo runs its action", async ({
  page,
  member,
}, testInfo) => {
  const hebrew = testInfo.project.use.locale === "he-IL";
  const violations = watchCspViolations(page);
  await openAsMember(page, member, "/dev/ui");
  // Only what opening the overlays adds counts here.
  await page.waitForLoadState("networkidle");
  violations.length = 0;
  const region = page.getByRole("region", { name: hebrew ? /התראות/ : /Notifications/ });
  await expect(region.getByRole("list")).toHaveAttribute("dir", hebrew ? "rtl" : "ltr");

  for (const [button, tone] of [
    [hebrew ? "הודעה" : "Message", "neutral"],
    [hebrew ? "הצלחה" : "Success", "success"],
    [hebrew ? "אזהרה" : "Warning", "warning"],
  ] as const) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(region.locator(`[data-tone="${tone}"]`)).toBeVisible();
  }
  // Only the toned ones carry an icon.
  await expect(region.locator('[data-tone="neutral"] svg')).toHaveCount(0);
  await expect(region.locator('[data-tone="success"] svg')).toHaveCount(1);

  // Deleting shows "Task deleted" with Undo; Undo runs and closes it.
  await page.getByRole("button", { name: hebrew ? "מחיקת משימה" : "Delete task" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: hebrew ? "מחיקה" : "Delete" })
    .click();
  const deleted = region.getByRole("listitem").filter({
    hasText: hebrew ? "המשימה נמחקה" : "Task deleted",
  });
  await expect(deleted).toBeVisible();
  const undo = deleted.getByRole("button", { name: hebrew ? "ביטול" : "Undo" });
  const size = await undo.boundingBox();
  expect(size!.height).toBeGreaterThanOrEqual(44);
  await undo.click();
  await expect(deleted).toBeHidden();
  await expect(region.getByText(hebrew ? "המשימה הוחזרה" : "Task restored")).toBeVisible();
  expect(violations).toEqual([]);
});
