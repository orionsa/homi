import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { watchCspViolations } from "./helpers";

// Spec 003, T006 and T007: using the money components in the gallery
// (/dev/ui), on both phone profiles and in both languages. Their look,
// accessibility, tap sizes and focus rings are checked with the rest of the
// gallery in gallery.spec.ts.

const hebrewOf = (testInfo: TestInfo) => testInfo.project.use.locale !== "en-US";

/** Opens the gallery in the project's language and waits until its scripts run (see pickers.spec.ts). */
const openGallery = async (page: Page, testInfo: TestInfo, extra = "") => {
  await page.goto(`/dev/ui?lang=${hebrewOf(testInfo) ? "he" : "en"}${extra}`);
  // Five photos up to spec 006, three more in the photo grid (spec 007).
  await expect(page.locator("main img")).toHaveCount(8);
};
const section = (page: Page, component: string) =>
  page.locator(`section[aria-labelledby="gallery-${component}"]`);

test("003 T006 the amount field accepts 42.5 and 1,250.50 and explains 1.234", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  const violations = watchCspViolations(page);
  await openGallery(page, testInfo);
  const field = section(page, "AmountInput").getByLabel(hebrew ? "מחיר" : "Price");
  const tooManyDecimals = hebrew
    ? "עד שתי ספרות אחרי הנקודה או הפסיק (אגורות)."
    : "At most two digits after the point or comma (agorot).";

  // The phone's keypad with a decimal point; typed left to right in both languages.
  await expect(field).toHaveAttribute("inputmode", "decimal");
  await expect(field).toHaveAttribute("dir", "ltr");

  for (const good of ["42.5", "1,250.50"]) {
    await field.fill(good);
    await field.blur();
    await expect(field, good).not.toHaveAttribute("aria-invalid", "true");
    await expect(section(page, "AmountInput").getByText(tooManyDecimals)).toHaveCount(1);
  }

  await field.fill("1.234");
  await field.blur();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  // The sample with an error from elsewhere shows the same message, so now there are two.
  await expect(section(page, "AmountInput").getByText(tooManyDecimals)).toHaveCount(2);
  await expect(field).toHaveAccessibleDescription(
    new RegExp(tooManyDecimals.replace(/[.()]/g, "\\$&")),
  );

  // Fixing it takes the message away straight away.
  await field.fill("1.23");
  await expect(field).not.toHaveAttribute("aria-invalid", "true");

  // The digits line up with the page's start, next to "₪" (left to right inside the field).
  expect(await field.evaluate((element) => getComputedStyle(element).textAlign)).toBe(
    hebrew ? "end" : "start",
  );
  // "₪" sits at the start of the line, and the amount next to it.
  const shekel = (await section(page, "AmountInput").getByText("₪").first().boundingBox())!;
  const box = (await field.boundingBox())!;
  if (hebrew) expect(shekel.x).toBeGreaterThan(box.x);
  else expect(shekel.x).toBeLessThan(box.x);
  expect(violations).toEqual([]);
});

test("003 T006 arrow keys move through the categories and the choices", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  const categories = section(page, "CategoryPicker");
  const supermarket = categories.getByRole("radio", {
    name: hebrew ? "סופר ופארם" : "Supermarket and pharmacy",
  });
  const foodOut = categories.getByRole("radio", { name: hebrew ? "אוכל בחוץ" : "Food out" });
  await expect(supermarket).toBeChecked();
  await expect(categories.getByRole("radio")).toHaveCount(14);

  await supermarket.focus();
  await page.keyboard.press("ArrowDown");
  await expect(foodOut).toBeChecked();
  await expect(foodOut).toBeFocused();

  // A tap on a category's tile chooses it.
  await categories
    .locator("label", { has: page.getByRole("radio", { name: hebrew ? "רכב" : "Car" }) })
    .click();
  await expect(categories.getByRole("radio", { name: hebrew ? "רכב" : "Car" })).toBeChecked();

  const mustOrNice = section(page, "SegmentedControl").getByRole("group", {
    name: hebrew ? "הכרחי או לא הכרחי" : "Must or nice-to-have",
  });
  const must = mustOrNice
    .first()
    .getByRole("radio", { name: hebrew ? "הכרחי" : "Must", exact: true });
  const nice = mustOrNice.first().getByRole("radio", {
    name: hebrew ? "לא הכרחי" : "Nice-to-have",
  });
  await expect(must).toBeChecked();
  await must.focus();
  await page.keyboard.press("ArrowDown");
  await expect(nice).toBeChecked();
});

test("003 T006 the month switcher's arrows change the month in the address", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo, "&month=2027-01");
  const switcher = page.getByRole("navigation", { name: hebrew ? "חודש" : "Month" });
  await expect(switcher).toContainText(hebrew ? "ינואר 2027" : "January 2027");

  const previous = switcher.getByRole("link", { name: hebrew ? "החודש הקודם" : "Previous month" });
  const next = switcher.getByRole("link", { name: hebrew ? "החודש הבא" : "Next month" });
  // The arrows point the reading way: previous towards the line's start.
  const previousBox = (await previous.boundingBox())!;
  const nextBox = (await next.boundingBox())!;
  if (hebrew) expect(previousBox.x).toBeGreaterThan(nextBox.x);
  else expect(previousBox.x).toBeLessThan(nextBox.x);
  const scale = await previous
    .locator("svg")
    .evaluate((element) => getComputedStyle(element).scale);
  if (hebrew) expect(scale).toBe("-1 1");
  else expect(scale).not.toBe("-1 1");

  await previous.click();
  await expect(page).toHaveURL(/month=2026-12/);
  await expect(switcher).toContainText(hebrew ? "דצמבר 2026" : "December 2026");
  // The gallery's other switches stay in the address.
  await expect(page).toHaveURL(new RegExp(`lang=${hebrew ? "he" : "en"}`));
  await next.click();
  await next.click();
  await expect(page).toHaveURL(/month=2027-02/);
  await expect(switcher).toContainText(hebrew ? "פברואר 2027" : "February 2027");
});

test("003 T007 typing in the combobox suggests, picks and creates", async ({ page }, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  const violations = watchCspViolations(page);
  await openGallery(page, testInfo);
  const combobox = section(page, "Combobox");
  const tags = combobox.getByRole("combobox", { name: hebrew ? "תגיות" : "Tags" });
  const list = combobox.getByRole("listbox", { name: hebrew ? "תגיות" : "Tags" });
  const chosen = () => combobox.locator("[data-slot=badge]").allTextContents();
  await expect(tags).toHaveAttribute("aria-expanded", "false");
  expect(await chosen()).toEqual([hebrew ? "טיול קיץ" : "Summer trip"]);

  // Typing suggests the house's tags that contain it, and offers to create it.
  await tags.click();
  await tags.pressSequentially(hebrew ? "שי" : "ren");
  await expect(tags).toHaveAttribute("aria-expanded", "true");
  await expect(list.getByRole("option")).toHaveText([
    hebrew ? "שיפוץ" : "Renovation",
    hebrew ? 'יצירת "שי"' : 'Create "ren"',
  ]);
  // The first suggestion is the active one; Enter picks it.
  await expect(tags).toHaveAttribute(
    "aria-activedescendant",
    (await list.getByRole("option").first().getAttribute("id"))!,
  );
  await page.keyboard.press("Enter");
  expect(await chosen()).toEqual(hebrew ? ["טיול קיץ", "שיפוץ"] : ["Summer trip", "Renovation"]);
  await expect(tags).toHaveValue("");

  // A name the house doesn't have yet: "Create" adds it, with a tap.
  await tags.pressSequentially(hebrew ? "קמפינג" : "Camping");
  await list.getByRole("option", { name: hebrew ? 'יצירת "קמפינג"' : 'Create "Camping"' }).click();
  expect(await chosen()).toEqual(
    hebrew ? ["טיול קיץ", "שיפוץ", "קמפינג"] : ["Summer trip", "Renovation", "Camping"],
  );
  await expect(tags).toBeFocused();

  // A name already chosen isn't offered again, nor created twice.
  await tags.pressSequentially(hebrew ? "קמפינג" : "camping");
  await expect(list.getByRole("option")).toHaveCount(0);
  await expect(tags).toHaveAttribute("aria-expanded", "false");
  await tags.fill("");

  // Escape closes the list; Backspace in the empty field removes the last one.
  await page.keyboard.press("ArrowDown");
  await expect(tags).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(tags).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Backspace");
  expect(await chosen()).toHaveLength(2);
  // A chip's remove button takes one away too.
  await combobox
    .getByRole("button", { name: hebrew ? "הסרת טיול קיץ" : "Remove Summer trip" })
    .click();
  expect(await chosen()).toEqual([hebrew ? "שיפוץ" : "Renovation"]);

  // A store is one choice: picking another replaces it.
  const store = combobox.getByRole("combobox", { name: hebrew ? "חנות" : "Store" });
  await store.click();
  await combobox.getByRole("option", { name: hebrew ? "בית מרקחת" : "Pharmacy" }).click();
  await store.pressSequentially(hebrew ? "כלי" : "hard");
  await page.keyboard.press("Enter");
  await expect(store.locator("xpath=..").locator("[data-slot=badge]")).toHaveText([
    hebrew ? "חנות לכלי בית" : "Hardware store",
  ]);
  expect(violations).toEqual([]);
});

test("003 T007 a money row and the month's tiles keep amounts' signs and direction", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  const rows = section(page, "MoneyRow");
  const groceries = rows.getByRole("link", {
    name: new RegExp(hebrew ? "קניות השבוע" : "Weekly shop"),
  });
  await expect(groceries).toContainText("₪482.30");
  await expect(groceries.getByRole("img", { name: "דנה כהן" })).toBeVisible();
  // The amount sits at the line's end.
  const amount = (await groceries.getByText("₪482.30").boundingBox())!;
  const label = (await groceries.getByText(hebrew ? "קניות השבוע" : "Weekly shop").boundingBox())!;
  if (hebrew) expect(amount.x).toBeLessThan(label.x);
  else expect(amount.x).toBeGreaterThan(label.x);
  await expect(rows.getByText(hebrew ? "הערכה" : "Estimate", { exact: true })).toBeVisible();

  const tiles = section(page, "SummaryTiles");
  await expect(
    tiles.getByText(hebrew ? "מזה ₪420.00 משוער או צפוי" : "₪420.00 of it estimated or expected"),
  ).toBeVisible();
  const overspent = tiles.getByText("-₪1,234.50", { exact: true });
  await expect(overspent).toBeVisible();
  // The minus sign stays in front of the amount, in Hebrew too.
  // The amount runs left to right in its own box, so "-" is drawn before "₪", and "₪" before the digits.
  const drawn = await overspent.evaluate((element) => {
    const at = (index: number) => {
      const range = document.createRange();
      range.setStart(element.firstChild!, index);
      range.setEnd(element.firstChild!, index + 1);
      return range.getBoundingClientRect().x;
    };
    return {
      direction: getComputedStyle(element).direction,
      minus: at(0),
      shekel: at(1),
      digit: at(2),
    };
  });
  expect(drawn.direction).toBe("ltr");
  expect(drawn.minus).toBeLessThan(drawn.shekel);
  expect(drawn.shekel).toBeLessThan(drawn.digit);
  await expect(tiles.getByText(hebrew ? "כולל הערכות" : "Includes estimates")).toBeVisible();
});

test("003 T007 a name typed but not picked is kept when the person leaves the field", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  const combobox = section(page, "Combobox");
  const store = combobox.getByRole("combobox", { name: hebrew ? "חנות" : "Store" });
  const chosen = () => store.locator("xpath=..").locator("[data-slot=badge]");

  // A new name: kept as a new one.
  await store.click();
  await store.pressSequentially(hebrew ? "מאפייה" : "Bakery");
  await page.keyboard.press("Tab");
  await expect(chosen()).toHaveText([hebrew ? "מאפייה" : "Bakery"]);
  await expect(store).toHaveValue("");

  // The house's own name, typed in other letters' case: the house's one replaces it.
  await store.click();
  await store.pressSequentially(hebrew ? "בית מרקחת" : "PHARMACY");
  await page.keyboard.press("Tab");
  await expect(chosen()).toHaveText([hebrew ? "בית מרקחת" : "Pharmacy"]);
});

test("003 T007 Escape in open suggestions inside a sheet closes only the suggestions", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  await openGallery(page, testInfo);
  await page.getByRole("button", { name: hebrew ? "הוספה מהירה" : "Quick add" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  const tags = sheet.getByRole("combobox", { name: hebrew ? "תגיות" : "Tags" });
  await tags.click();
  await tags.pressSequentially(hebrew ? "טי" : "tr");
  await expect(tags).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("Escape");
  await expect(tags).toHaveAttribute("aria-expanded", "false");
  await expect(sheet).toBeVisible();

  // With the suggestions closed, Escape closes the sheet as before.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("009 T009 progress and share bars fill from the start edge, with words for over budget", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  const violations = watchCspViolations(page);
  await openGallery(page, testInfo);
  const bars = section(page, "ProgressBar");

  // Three bars: normal, warning and over budget, each with a hatched part.
  await expect(bars.locator('[data-tone="normal"]')).toHaveCount(1);
  await expect(bars.locator('[data-tone="warning"]')).toHaveCount(1);
  await expect(bars.locator('[data-tone="over"]')).toHaveCount(1);
  await expect(bars.locator('[data-part="estimate"]')).toHaveCount(2);
  await expect(
    bars.getByText(hebrew ? "חריגה מהתקציב ב־₪100.00" : "Over budget by ₪100.00"),
  ).toBeVisible();

  // Each bar's solid part starts at the start edge: the right in Hebrew, the left in English.
  for (const tone of ["normal", "warning", "over"]) {
    const track = (await bars.locator(`[data-tone="${tone}"]`).boundingBox())!;
    const real = (await bars.locator(`[data-tone="${tone}"] [data-part="real"]`).boundingBox())!;
    if (hebrew)
      expect(Math.abs(real.x + real.width - (track.x + track.width)), tone).toBeLessThan(1);
    else expect(Math.abs(real.x - track.x), tone).toBeLessThan(1);
    // The hatched part comes right after the solid one, towards the end.
    const estimate = bars.locator(`[data-tone="${tone}"] [data-part="estimate"]`);
    if ((await estimate.count()) === 1) {
      const hatched = (await estimate.boundingBox())!;
      if (hebrew) expect(Math.abs(hatched.x + hatched.width - real.x), tone).toBeLessThan(1);
      else expect(Math.abs(hatched.x - (real.x + real.width)), tone).toBeLessThan(1);
    }
  }

  // The split bar: must first, at the start edge, with its share in words.
  const share = section(page, "ShareBar");
  const track = (await share.locator('[data-part="0"]').first().locator("..").boundingBox())!;
  const must = (await share.locator('[data-part="0"]').first().boundingBox())!;
  if (hebrew) expect(Math.abs(must.x + must.width - (track.x + track.width))).toBeLessThan(1);
  else expect(Math.abs(must.x - track.x)).toBeLessThan(1);
  await expect(share.locator("li").getByText("70%")).toBeVisible();

  // Nothing sticks out sideways on a phone.
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const box of [track, must]) expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(violations).toEqual([]);
});

test("009 T010 the trend's oldest month is at the start edge, and the pie, trend and comparison draw", async ({
  page,
}, testInfo) => {
  const hebrew = hebrewOf(testInfo);
  const violations = watchCspViolations(page);
  await openGallery(page, testInfo);

  // The trend: January (oldest) at the start edge, December at the end.
  const trend = section(page, "TrendChart");
  const first = (await trend.locator('[data-month="2026-01"]').first().boundingBox())!;
  const last = (await trend.locator('[data-month="2026-12"]').first().boundingBox())!;
  if (hebrew) expect(first.x).toBeGreaterThan(last.x);
  else expect(first.x).toBeLessThan(last.x);
  // Two months without data are gaps; December's estimated part is hatched on top of its expenses.
  await expect(trend.locator('[data-empty="true"]')).toHaveCount(2);
  const december = trend.locator('[data-month="2026-12"]').first();
  const hatched = (await december.locator('[data-part="estimate"]').boundingBox())!;
  const solid = (await december.locator('[data-part="expenses"]').boundingBox())!;
  expect(hatched.height).toBeGreaterThan(0);
  expect(Math.abs(hatched.y + hatched.height - solid.y)).toBeLessThan(1);
  // One series: the budget line steps up, and months above it say so in words.
  const single = trend.locator("ol").nth(1);
  const early = (await single
    .locator('[data-month="2026-01"] [data-part="reference"]')
    .boundingBox())!;
  const late = (await single
    .locator('[data-month="2026-12"] [data-part="reference"]')
    .boundingBox())!;
  expect(late.y).toBeLessThan(early.y);
  await expect(single.locator('[data-part="over"]').first()).toBeVisible();

  // The pie: six slices, Bills' estimated part hatched, and its rows are links.
  const pie = section(page, "PieChart");
  await expect(pie.locator('path[data-part="estimate"]')).toHaveCount(1);
  await expect(pie.getByRole("link")).toHaveCount(6);

  // Comparison bars: up towards the end edge, down towards the start edge, and one "new".
  const comparison = section(page, "ComparisonBars");
  const up = (await comparison.locator('[data-part="up"]').first().boundingBox())!;
  const down = (await comparison.locator('[data-part="down"]').first().boundingBox())!;
  if (hebrew) expect(up.x).toBeLessThan(down.x);
  else expect(up.x).toBeGreaterThan(down.x);
  await expect(
    comparison.locator("li").getByText(hebrew ? "חדש" : "new", { exact: true }),
  ).toBeVisible();

  // Nothing sticks out sideways on a phone.
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const box of [first, last, up, down]) expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(violations).toEqual([]);
});
