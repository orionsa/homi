import { expect, test, type Locator, type Page } from "@playwright/test";

// Spec 014, T003: the text box for many lines, in the gallery (/dev/ui, "Input").
// Its samples suggest "Bread", "Breadcrumbs" and "Brown rice" for "br".

/** The first one: the second shows an error and never changes. */
async function openField(page: Page, lang: "he" | "en" = "en") {
  await page.goto(`/dev/ui?lang=${lang}`);
  const name = lang === "en" ? "Items, one per line" : "פריטים, אחד בכל שורה";
  const field = page.getByRole("textbox", { name }).first();
  const options = page.getByRole("listbox", { name }).first().getByRole("option");
  const button = page.getByRole("button", {
    name: lang === "en" ? /^Add( \d+ lines?)?$/ : /^הוספ/,
  });
  const add = button.and(
    page.locator(`xpath=//*[@id="${await field.getAttribute("id")}"]/..//button`),
  );
  await field.click();
  return { field, options, add };
}

/** Pastes as a person does; line breaks stay. */
const paste = (field: Locator, text: string) =>
  field.evaluate((element, pasted) => {
    element.focus();
    document.execCommand("insertText", false, pasted);
  }, text);

test("014 AC-1.1 Enter and pasted line breaks make lines, and nothing is submitted", async ({
  page,
}) => {
  const { field, add } = await openField(page);
  await expect(add).toBeDisabled();
  const oneLine = (await field.boundingBox())!.height;
  await field.pressSequentially("milk\neggs\n");
  await expect(field).toHaveValue("milk\neggs\n");
  await paste(field, "tomato\ntoilet paper");
  await expect(field).toHaveValue("milk\neggs\ntomato\ntoilet paper");
  await expect(add).toHaveText("Add 4 lines");
  expect((await field.boundingBox())!.height).toBeGreaterThan(oneLine * 2);

  // It stops growing at about eight lines, then scrolls inside.
  await paste(field, "\nx".repeat(4));
  const eight = (await field.boundingBox())!.height;
  await paste(field, "\nx".repeat(30));
  expect(Math.abs((await field.boundingBox())!.height - eight)).toBeLessThan(4);
  expect(await field.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

  // The button submits, and the field is ready for more.
  await add.click();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
});

test("014 AC-1.7 the suggestion picked is for the line the cursor is on", async ({ page }) => {
  const { field, options, add } = await openField(page);
  await field.pressSequentially("br");
  await expect(options).toHaveText(["Bread", "Breadcrumbs", "Brown rice"]);
  // Below the button, not over it, and big enough to tap.
  const button = (await add.boundingBox())!;
  const first = (await options.first().boundingBox())!;
  expect(first.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(first.height).toBeGreaterThanOrEqual(44);
  expect(button.height).toBeGreaterThanOrEqual(44);

  // A line in the middle: the others stay, and typing goes on from its end.
  await field.fill("milk\n\neggs");
  await field.press("ControlOrMeta+Home");
  await field.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(5, 5));
  await field.pressSequentially("ric");
  await options.getByText("Brown rice").click();
  await expect(field).toHaveValue("milk\nBrown rice\neggs");
  await expect(options.first()).toBeHidden();
  await expect(field).toBeFocused();
  await field.pressSequentially(" 2");
  await expect(field).toHaveValue("milk\nBrown rice 2\neggs");
});

test("the keys: down into the suggestions, Enter picks, Escape leaves, Enter otherwise a new line", async ({
  page,
}) => {
  const { field, options } = await openField(page);
  await field.pressSequentially("milk\nbr");
  await expect(options).toHaveCount(3);
  await expect(field).not.toHaveAttribute("aria-activedescendant");
  await field.press("ArrowDown");
  await field.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(field).toHaveAttribute(
    "aria-activedescendant",
    (await options.nth(1).getAttribute("id"))!,
  );
  await field.press("Enter");
  await expect(field).toHaveValue("milk\nBreadcrumbs");

  // With no suggestion chosen, Enter is a line; up from the first goes back to the text.
  await field.press("Enter");
  await field.pressSequentially("br");
  await field.press("ArrowDown");
  await field.press("ArrowUp");
  await field.press("Enter");
  await expect(field).toHaveValue("milk\nBreadcrumbs\nbr\n");

  // Escape closes them, and Enter is a line again.
  await field.pressSequentially("ric");
  await field.press("ArrowDown");
  await field.press("Escape");
  await expect(options.first()).toBeHidden();
  await field.press("Enter");
  await expect(field).toHaveValue("milk\nBreadcrumbs\nbr\nric\n");
});

test("in Hebrew at 320 px: typed text keeps its direction and nothing sticks out", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const { field, options } = await openField(page, "he");
  await field.pressSequentially("2 פיתות\nלח");
  await expect(options).toHaveText(["לחם", "לחמניות"]);
  await expect(field).toHaveCSS("direction", "rtl");
  await options.first().click();
  await expect(field).toHaveValue("2 פיתות\nלחם");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
