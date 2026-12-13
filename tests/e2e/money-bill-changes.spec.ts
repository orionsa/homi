import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addDefaultCategories,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { addMonths, shown, thisMonth } from "./money-dates";

// Spec 003, T014: changing bills "just this one" or "from now on",
// stopping, deleting and restoring them, and past payments (User Story 3),
// on both phone profiles and in both languages.

const TEXT = {
  he: {
    paid: "שולם",
    seeExpense: "להוצאה",
    amount: "סכום",
    billAmount: "סכום לכל תשלום",
    scopeHint: "ההוצאה הזו הגיעה מתשלום קבוע. לשנות גם את התשלום הקבוע?",
    fromNow: "מעכשיו והלאה",
    save: "שמירה",
    payment: "תשלום",
    changeSave: "שמירת השינויים",
    changed: "התשלום הקבוע שונה",
    endsOn: "תאריך סיום (לא חובה)",
    stopSave: "שמירת תאריך הסיום",
    ended: "הסתיים",
    delete: "מחיקת התשלום הקבוע",
    deleted: "התשלום הקבוע נמחק",
    undo: "ביטול",
    restored: "התשלום הקבוע הוחזר",
    settings: "הגדרות כסף",
    deletedList: "נמחקו",
    restore: "שחזור",
    name: "שם",
    firstDueOn: "תאריך התשלום הראשון",
    pastPeriods: "תאריך התשלום הראשון כבר עבר: נוספים 4 תשלומים שכבר הגיע זמנם.",
    markAllPaid: "סימון של כולם כשולמו",
    saveBill: "שמירת התשלום",
    subscriptions: "מנויים",
    paymentLabel: (date: string) => `תשלום ל־${date}`,
    waiting: "מחכה",
  },
  en: {
    paid: "Paid",
    seeExpense: "See the expense",
    amount: "Amount",
    billAmount: "Amount per payment",
    scopeHint: "This expense came from a recurring bill. Change the bill too?",
    fromNow: "From now on",
    save: "Save",
    payment: "Payment",
    changeSave: "Save changes",
    changed: "Bill changed",
    endsOn: "End date (optional)",
    stopSave: "Save end date",
    ended: "Ended",
    delete: "Delete bill",
    deleted: "Bill deleted",
    undo: "Undo",
    restored: "Bill restored",
    settings: "Money settings",
    deletedList: "Deleted",
    restore: "Restore",
    name: "Name",
    firstDueOn: "First payment date",
    pastPeriods:
      "The first payment date is in the past: this adds 4 payments that are already due.",
    markAllPaid: "Mark them all as paid",
    saveBill: "Save bill",
    subscriptions: "Subscriptions",
    paymentLabel: (date: string) => `Payment due ${date}`,
    waiting: "Waiting",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

async function houseWithGym(
  newcomer: E2eNewcomer,
  outsider: E2eNewcomer,
  testInfo: TestInfo,
  firstDueMonth: string,
): Promise<{ house: E2eHouse; billId: string }> {
  const house = await houseOfTwo("Bill changes", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const billId = await addBillTo(house.houseId, {
    name: "Gym",
    amount: 15000,
    category: "subscriptions",
    payerId: house.adminId,
    frequency: "monthly",
    firstDueOn: `${firstDueMonth}-01`,
    isFixed: true,
  });
  return { house, billId };
}

/** The amount on a payment's page. */
/**
 * Opens `path` right after a save. The save's own refresh of the bill page
 * can still be on its way after its message shows, and would interrupt the
 * first attempt (seen on the iPhone projects in CI): then it's opened again.
 */
async function openAfterSave(page: Page, path: string) {
  try {
    await page.goto(path);
  } catch (error) {
    if (!String(error).includes("is interrupted by another navigation")) throw error;
    await page.goto(path);
  }
}

async function paymentAmount(page: Page, billId: string, month: string) {
  await openAfterSave(page, `/money/bills/${billId}/${month}`);
  return page.locator("main").getByText(/^₪/).first();
}

test("003 AC-1.8 editing a bill's expense asks just this one or from now on", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { billId } = await houseWithGym(newcomer, outsider, testInfo, addMonths(thisMonth(), -1));
  const last = addMonths(thisMonth(), -1);
  await signInTo(page, newcomer, `/money/bills/${billId}/${last}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.paid, exact: true }).click();
  await page.waitForURL((url) => url.pathname === `/money/bills/${billId}`);
  await page.goto(`/money/bills/${billId}/${last}`);
  await page.getByRole("link", { name: text.seeExpense }).click();
  await page.waitForURL(/\/money\/expenses\//);
  await hydrated(page);

  // Not asked until something the bill has is changed.
  await expect(page.getByText(text.scopeHint)).toHaveCount(0);
  await page.getByLabel(text.amount, { exact: true }).fill("180");
  await expect(page.getByText(text.scopeHint)).toBeVisible();
  await page.getByRole("radio", { name: text.fromNow }).locator("..").click();
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/money");

  // The bill changed from that payment on: this month's payment is ₪180.00.
  await expect(await paymentAmount(page, billId, thisMonth())).toHaveText("₪180.00");
});

test("003 AC-3.8 from now on leaves this month alone", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { billId } = await houseWithGym(newcomer, outsider, testInfo, thisMonth());
  const next = addMonths(thisMonth(), 1);
  await signInTo(page, newcomer, `/money/bills/${billId}`);
  await hydrated(page);
  const change = page.locator("section[aria-labelledby=change-bill]");
  await change
    .getByLabel(text.payment, { exact: true })
    .selectOption({ label: text.paymentLabel(shown(`${next}-01`)) });
  await change.getByRole("radio", { name: text.fromNow }).locator("..").click();
  await change.getByLabel(text.billAmount).fill("170");
  await change.getByRole("button", { name: text.changeSave }).click();
  await expect(page.getByText(text.changed, { exact: true })).toBeVisible();

  await expect(await paymentAmount(page, billId, thisMonth())).toHaveText("₪150.00");
  await expect(await paymentAmount(page, billId, next)).toHaveText("₪170.00");
});

test("003 AC-3.9 stopping a bill", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const last = addMonths(thisMonth(), -1);
  const { billId } = await houseWithGym(newcomer, outsider, testInfo, last);
  await signInTo(page, newcomer, `/money/bills/${billId}`);
  await hydrated(page);
  const stop = page.locator("section[aria-labelledby=stop-bill]");
  await stop.getByLabel(text.endsOn).fill(`${last}-15`);
  await stop.getByRole("button", { name: text.stopSave }).click();
  await expect(page.getByText(text.ended, { exact: true })).toBeVisible();
  // Nothing of it counts this month any more.
  await openAfterSave(page, "/money");
  await expect(
    page.locator("section[aria-labelledby=month-expenses]").getByText("Gym"),
  ).toHaveCount(0);
});

test("003 AC-3.10 deleting and restoring a bill", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { billId } = await houseWithGym(newcomer, outsider, testInfo, thisMonth());
  await signInTo(page, newcomer, `/money/bills/${billId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === "/money/bills");
  await expect(page.getByText(text.deleted, { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Gym" })).toHaveCount(0);
  await page.getByRole("button", { name: text.undo }).click();
  await expect(page.getByText(text.restored, { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Gym" })).toHaveCount(1);

  // Deleted again; restored from money settings.
  await page.goto(`/money/bills/${billId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.delete }).click();
  await page.waitForURL((url) => url.pathname === "/money/bills");
  await page.goto("/money/settings/deleted");
  const deleted = page.getByRole("listitem").filter({ hasText: "Gym" });
  await deleted.getByRole("button", { name: new RegExp(text.restore) }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Gym" })).toHaveCount(0);
  await page.goto("/money/bills");
  await expect(page.getByRole("listitem").filter({ hasText: "Gym" })).toHaveCount(1);
});

test("003 T014 a past first date offers Mark them all as paid", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Past bills", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  await signInTo(page, newcomer, "/money/bills/new");
  await hydrated(page);
  await page.getByLabel(text.name).fill("Gym");
  await page.getByLabel(text.billAmount).fill("150");
  await page.getByRole("radio", { name: text.subscriptions }).locator("..").click();
  await page.getByLabel(text.firstDueOn).fill(`${addMonths(thisMonth(), -3)}-01`);
  await expect(page.getByText(text.pastPeriods)).toBeVisible();
  await page.getByRole("checkbox", { name: text.markAllPaid }).click();
  await page.getByRole("button", { name: text.saveBill }).click();
  await page.waitForURL(/\/money\/bills\/[0-9a-f-]{36}$/);
  // Nothing waits: all four payments are paid.
  await expect(page.locator("section[aria-labelledby=bill-payments]")).not.toContainText(
    text.waiting,
  );
  await page.goto("/money");
  await expect(page.locator("section[aria-labelledby=waiting-bills]")).toHaveCount(0);
});
