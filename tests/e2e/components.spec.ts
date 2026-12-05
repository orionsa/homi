import { expect, test } from "./fixtures";
import { openAsMember } from "./helpers";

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
  await expect(buttons).toHaveCount(7);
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
