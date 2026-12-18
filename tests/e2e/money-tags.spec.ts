import type { Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addExpenseTo,
  addTagTo,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { thisMonth } from "./money-dates";

// Spec 003, T021: the tags field, the tags list and a tag's page (User
// Story 6), on both phone profiles and in both languages.

const TEXT = {
  he: {
    amount: "סכום",
    supermarket: "סופר ופארם",
    moreDetails: "פרטים נוספים",
    tags: "תגיות",
    remove: (name: string) => `הסרת ${name}`,
    save: "שמירה",
    tagsLink: "תגיות",
    total: "העלות הסופית",
    rename: "שם",
    renameSave: "שינוי השם",
    renamed: "שם התגית שונה",
    archive: "העברה לארכיון",
    unarchive: "הוצאה מהארכיון",
    archived: "בארכיון",
    inUse: "התגית הזו נמצאת על הוצאות, ולכן אי אפשר למחוק אותה.",
    delete: "מחיקת התגית",
    deleted: "התגית נמחקה",
  },
  en: {
    amount: "Amount",
    supermarket: "Supermarket and pharmacy",
    moreDetails: "More details",
    tags: "Tags",
    remove: (name: string) => `Remove ${name}`,
    save: "Save",
    tagsLink: "Tags",
    total: "What it finally cost",
    rename: "Name",
    renameSave: "Rename",
    renamed: "Tag renamed",
    archive: "Archive",
    unarchive: "Take out of the archive",
    archived: "Archived",
    inUse: "This tag is on expenses, so it can't be deleted.",
    delete: "Delete tag",
    deleted: "Tag deleted",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function house(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
): Promise<E2eHouse> {
  const made = await houseOfTwo("Tags house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(made.houseId);
  return made;
}

const chosenTags = (page: Page, text: (typeof TEXT)["en"]) =>
  page.getByRole("combobox", { name: text.tags }).locator("xpath=..").locator("[data-slot=badge]");

test("003 AC-6.1 creating and picking a tag while adding an expense", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  await addTagTo(made.houseId, "Garden");
  await signInTo(page, newcomer, "/money/expenses/new");
  await hydrated(page);
  await page.getByLabel(text.amount).fill("80");
  await page.getByRole("radio", { name: text.supermarket }).locator("..").click();
  await page.getByRole("button", { name: text.moreDetails }).click();
  const tags = page.getByRole("combobox", { name: text.tags });
  await tags.click();
  await tags.pressSequentially("gar");
  await page.getByRole("option", { name: "Garden" }).click();
  await tags.pressSequentially("Greece 2026");
  // The typed name is wrapped in direction marks (isolate()), so match it loosely.
  await page.getByRole("option").filter({ hasText: "Greece 2026" }).click();
  await expect(chosenTags(page, text)).toHaveText(["Garden", "Greece 2026"]);
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/money");

  await page.getByRole("link", { name: text.tagsLink, exact: true }).click();
  await expect(page.getByRole("link", { name: "Greece 2026" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Garden" })).toBeVisible();
});

test("003 AC-1.4 more details sets tags", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  const expenseId = await addExpenseTo(made.houseId, {
    paidBy: made.adminId,
    category: "supermarket",
    amount: 1000,
    paidOn: `${thisMonth()}-01`,
  });
  await addTagTo(made.houseId, "Party");
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await hydrated(page);
  const tags = page.getByRole("combobox", { name: text.tags });
  await tags.click();
  await tags.pressSequentially("par");
  await page.getByRole("option", { name: "Party" }).click();
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await page.goto(`/money/expenses/${expenseId}`);
  await expect(chosenTags(page, text)).toHaveText(["Party"]);
});

test("003 AC-6.2 removing a tag from an expense", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  const expenseId = await addExpenseTo(made.houseId, {
    paidBy: made.adminId,
    category: "supermarket",
    amount: 1000,
    paidOn: `${thisMonth()}-01`,
  });
  await addTagTo(made.houseId, "One", [expenseId]);
  await addTagTo(made.houseId, "Two", [expenseId]);
  await signInTo(page, newcomer, `/money/expenses/${expenseId}`);
  await hydrated(page);
  await expect(chosenTags(page, text)).toHaveText(["One", "Two"]);
  await page.getByRole("button", { name: text.remove("One") }).click();
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/money");
  await page.goto(`/money/expenses/${expenseId}`);
  await expect(chosenTags(page, text)).toHaveText(["Two"]);
});

test("003 AC-6.3 the tag page's totals", async ({ page, newcomer, outsider }, testInfo) => {
  const made = await house(newcomer, outsider, testInfo);
  const expenses = [
    await addExpenseTo(made.houseId, {
      paidBy: made.adminId,
      category: "leisure",
      amount: 245000,
      paidOn: "2031-02-05",
      description: "Flight",
      isMust: false,
    }),
    await addExpenseTo(made.houseId, {
      paidBy: made.adminId,
      category: "housing",
      amount: 180000,
      paidOn: "2031-05-02",
      description: "Hotel",
    }),
  ];
  const tagId = await addTagTo(made.houseId, "Trip", expenses);
  await signInTo(page, newcomer, `/money/tags/${tagId}`);
  const total = page.locator("section[aria-labelledby=tag-total]");
  await expect(total).toContainText("₪4,250.00");
  await expect(page.locator("section[aria-labelledby=tag-by-month]")).toContainText("₪2,450.00");
  await expect(page.locator("section[aria-labelledby=tag-by-month]")).toContainText("₪1,800.00");
  await expect(
    page.locator("section[aria-labelledby=tag-expenses]").getByRole("listitem"),
  ).toHaveCount(2);
});

test("003 AC-6.5 renaming a tag", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  const tagId = await addTagTo(made.houseId, "Old name");
  await signInTo(page, newcomer, `/money/tags/${tagId}`);
  await hydrated(page);
  await page.getByLabel(text.rename).fill("New name");
  await page.getByRole("button", { name: text.renameSave }).click();
  await expect(page.getByText(text.renamed, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "New name" })).toBeVisible();
});

test("003 AC-6.6 archiving and unarchiving", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  const tagId = await addTagTo(made.houseId, "Summer");
  await signInTo(page, newcomer, `/money/tags/${tagId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.archive }).click();
  await expect(page.getByRole("button", { name: text.unarchive })).toBeVisible();
  await page.goto("/money/tags");
  await expect(page.getByRole("heading", { name: text.archived })).toBeVisible();
  await page.goto(`/money/tags/${tagId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.unarchive }).click();
  await expect(page.getByRole("button", { name: text.archive })).toBeVisible();
});

test("003 AC-6.7 delete offers archive for a tag in use", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const made = await house(newcomer, outsider, testInfo);
  const expenseId = await addExpenseTo(made.houseId, {
    paidBy: made.adminId,
    category: "supermarket",
    amount: 1000,
    paidOn: `${thisMonth()}-01`,
  });
  const used = await addTagTo(made.houseId, "Used", [expenseId]);
  const unused = await addTagTo(made.houseId, "Unused");
  await signInTo(page, newcomer, `/money/tags/${used}`);
  await expect(page.getByText(text.inUse)).toBeVisible();
  await expect(page.getByRole("button", { name: text.delete })).toHaveCount(0);
  await expect(page.getByRole("button", { name: text.archive })).toBeVisible();

  await page.goto(`/money/tags/${unused}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === "/money/tags");
  await expect(page.getByText(text.deleted, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Unused" })).toHaveCount(0);
});

// Spec 009, T016: a tag's figures as charts (User Story 11). Locally the
// `dashboard` switch is on; with it off the page is spec 003's lists
// (src/app/(app)/(shell)/money/release-gate.test.ts).

/** A tag on a ₪2,450 flight (Leisure, nice-to-have) in February and a ₪1,800 hotel (Housing) in May 2031. */
async function tripTag(made: E2eHouse): Promise<string> {
  const expenses = [
    await addExpenseTo(made.houseId, {
      paidBy: made.adminId,
      category: "leisure",
      amount: 245000,
      paidOn: "2031-02-05",
      description: "Flight",
      isMust: false,
    }),
    await addExpenseTo(made.houseId, {
      paidBy: made.adminId,
      category: "housing",
      amount: 180000,
      paidOn: "2031-05-02",
      description: "Hotel",
    }),
  ];
  return addTagTo(made.houseId, "Trip", expenses);
}

const charts = (page: Page) => page.locator("section[aria-labelledby=tag-charts]");

test("009 AC-11.1 a tag's page shows its pie, month columns and must split, and a pie row filters its expenses", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = languageOf(testInfo) === "he";
  const made = await house(newcomer, outsider, testInfo);
  const tagId = await tripTag(made);
  await signInTo(page, newcomer, `/money/tags/${tagId}`);
  await hydrated(page);
  // The pie, February to May as four columns (March and April empty), the split.
  await expect(charts(page).locator('[data-chart="pie"]')).toBeAttached();
  const months = charts(page).locator("li[data-month]");
  await expect(months).toHaveCount(4);
  await expect(months.first()).toHaveAttribute("data-month", "2031-02");
  await expect(months.last()).toHaveAttribute("data-month", "2031-05");
  await expect(charts(page)).toContainText(hebrew ? "הכרחי" : "Must");
  // Nothing is hatched: a tag has no estimates.
  await expect(charts(page).locator('[data-part="estimate"]')).toHaveCount(0);

  // A pie row: only that category's expenses of the tag.
  await charts(page)
    .getByRole("link", { name: new RegExp(hebrew ? "פנאי" : "Leisure") })
    .click();
  await expect(page).toHaveURL(/category=/);
  const list = page.locator("section[aria-labelledby=tag-expenses]").getByRole("listitem");
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("Flight");
  await page.getByRole("link", { name: hebrew ? "הכול" : "All", exact: true }).click();
  await expect(list).toHaveCount(2);
});

test("009 AC-11.2 the charts' amounts equal the tag's lists", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const hebrew = languageOf(testInfo) === "he";
  const made = await house(newcomer, outsider, testInfo);
  const tagId = await tripTag(made);
  await signInTo(page, newcomer, `/money/tags/${tagId}`);
  const byCategory = page.getByRole("table", { name: hebrew ? "לפי קטגוריה" : "By category" });
  await expect(byCategory).toContainText("₪2,450.00");
  await expect(byCategory).toContainText("₪1,800.00");
  const byMonth = page.getByRole("table", { name: hebrew ? "לפי חודש" : "By month" });
  await expect(byMonth).toContainText("₪2,450.00");
  await expect(byMonth).toContainText("₪1,800.00");
  const split = page.getByRole("table", {
    name: hebrew ? "הכרחי או לא הכרחי" : "Must or nice-to-have",
  });
  await expect(split).toContainText("₪1,800.00");
  await expect(split).toContainText("₪2,450.00");
  // The same amounts as the lists beside them.
  await expect(page.locator("section[aria-labelledby=tag-by-month]")).toContainText("₪2,450.00");
  await expect(page.locator("section[aria-labelledby=tag-total]")).toContainText("₪4,250.00");
});

test("009 AC-11.3 a tag without expenses has no charts", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const made = await house(newcomer, outsider, testInfo);
  const tagId = await addTagTo(made.houseId, "Empty tag");
  await signInTo(page, newcomer, `/money/tags/${tagId}`);
  await expect(page.locator("section[aria-labelledby=tag-total]")).toBeVisible();
  await expect(charts(page)).toHaveCount(0);
});
