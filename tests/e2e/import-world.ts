import type { Locator, Page, TestInfo } from "@playwright/test";

import type { SheetTab } from "../../src/lib/sheet-import";
import {
  addDefaultCategories,
  expect,
  houseOfTwo,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { isHebrew, signInTo } from "./helpers";

import en from "../../messages/en.json" with { type: "json" };
import he from "../../messages/he.json" with { type: "json" };

/**
 * What the import's browser tests share (spec 015): the fake Google
 * (scripts/fake-google.ts) in place of the real one, and made-up spreadsheets
 * only. Every test uses a spreadsheet and a Google account of its own, since
 * the projects share the one fake.
 */

export const languageOf = (testInfo: TestInfo): "he" | "en" =>
  isHebrew(testInfo.project.use.locale) ? "he" : "en";

/** The app's own words, in the language the test runs in. */
export const messagesOf = (testInfo: TestInfo) => (languageOf(testInfo) === "he" ? he : en);

/** Where the browser tests' fake Google listens (playwright.config.ts). */
const FAKE_GOOGLE = "http://127.0.0.1:3102";
export async function inGoogle(page: Page, form: Record<string, string>): Promise<void> {
  expect((await page.request.post(`${FAKE_GOOGLE}/control`, { form })).ok()).toBe(true);
}

export type Sheet = { title: string; account: string };

/** A spreadsheet the person made: with these tabs, or two months and a hidden tab. */
export async function addSheet(page: Page, tabs?: Record<string, SheetTab>): Promise<Sheet> {
  const id = crypto.randomUUID();
  const sheet = { title: `Old money ${id}`, account: `sheets-${id}@example.com` };
  await inGoogle(page, { ...sheet, ...(tabs ? { tabs: listOf(tabs) } : { sample: "1" }) });
  return sheet;
}

/** The person changes these tabs of it in Google Sheets. */
export const changeSheet = (page: Page, sheet: Sheet, tabs: Record<string, SheetTab>) =>
  inGoogle(page, { title: sheet.title, tabs: listOf(tabs) });

const listOf = (tabs: Record<string, SheetTab>) =>
  JSON.stringify(Object.entries(tabs).map(([title, typed]) => ({ title, typed })));

/** A house with the default money categories, `admin` and another adult. */
export async function moneyHouse(
  testInfo: TestInfo,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
): Promise<E2eHouse> {
  const house = await houseOfTwo("Import house", admin, adult, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  return house;
}

/** Signs in and chooses the spreadsheet on the fake Google's page: the import's first step. */
export async function startImport(
  page: Page,
  testInfo: TestInfo,
  who: E2eNewcomer,
  sheet: Sheet,
): Promise<void> {
  await signInTo(page, who, "/money/import");
  await chooseFile(page, messagesOf(testInfo).import.choose, sheet);
}

/** Chooses it on the fake Google's page, starting from a button or link of Homi's. */
export async function chooseFile(page: Page, label: string, sheet: Sheet): Promise<void> {
  await page.getByRole("link", { name: label, exact: true }).click();
  await page.getByLabel(sheet.title).check();
  await page.getByRole("button", { name: "Choose" }).click();
  await page.waitForURL("**/money/import/new");
}

/** Step 1: the month, as "2026-01", and the tab, when there are several. */
export async function chooseMonthAndTab(
  page: Page,
  testInfo: TestInfo,
  month: string,
  tab?: string,
): Promise<void> {
  const t = messagesOf(testInfo).import;
  const [year, number] = month.split("-").map(Number);
  await page.getByLabel(t.year, { exact: true }).selectOption(String(year));
  await page.getByLabel(t.month, { exact: true }).selectOption(String(number));
  if (tab) await page.getByLabel(t.tab, { exact: true }).selectOption({ label: tab });
  await goOn(page, testInfo);
  await expect(page.getByRole("heading", { name: t.tablesTitle })).toBeVisible();
}

/** The choice for one old name of the sheet. */
export const oldName = (page: Page, name: string): Locator =>
  page
    .locator("li")
    .filter({ has: page.getByRole("combobox", { name: new RegExp(`^\\W?${name}\\W?$`, "u") }) })
    .getByRole("combobox");

/** Step 3: every old name of the first month that has no answer yet goes to a category. */
export async function answerNames(
  page: Page,
  testInfo: TestInfo,
  answers?: Record<string, string>,
): Promise<void> {
  const t = messagesOf(testInfo);
  const names = answers ?? {
    "סופר/פארם": t.financeCategories.supermarket,
    "דלק/רכב": t.financeCategories.car,
    תקשורת: t.financeCategories.bills,
    [t.import.noCategory]: t.financeCategories.gifts_events,
  };
  for (const [name, category] of Object.entries(names)) {
    await oldName(page, name).selectOption({ label: category });
  }
}

/** "Continue". */
export const goOn = (page: Page, testInfo: TestInfo) =>
  page.getByRole("button", { name: messagesOf(testInfo).import.next, exact: true }).click();
export const goBack = (page: Page, testInfo: TestInfo) =>
  page.getByRole("button", { name: messagesOf(testInfo).import.back, exact: true }).click();

/** Nothing sticks out on a narrow phone. */
export async function expectFitsNarrowPhone(page: Page): Promise<void> {
  const before = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize(before);
}

/** Signs in and goes as far as the old names of a month. */
export async function toNames(
  page: Page,
  testInfo: TestInfo,
  who: E2eNewcomer,
  { sheet, month = "2026-01", tab }: { sheet: Sheet; month?: string; tab?: string },
): Promise<void> {
  await startImport(page, testInfo, who, sheet);
  await chooseMonthAndTab(page, testInfo, month, tab);
  await goOn(page, testInfo);
  await expect(
    page.getByRole("heading", { name: messagesOf(testInfo).import.matchTitle }),
  ).toBeVisible();
}

/** One unsure row in the review, by its number in the sheet. */
export const unsureRow = (page: Page, number: number): Locator =>
  page.getByRole("listitem").filter({ hasText: new RegExp(`(Row|שורה) ${number},`) });

/** Says what to do with it. */
export const decideRow = (
  page: Page,
  testInfo: TestInfo,
  number: number,
  what: "asItIs" | "correct" | "leaveOut",
) => unsureRow(page, number).getByText(messagesOf(testInfo).import[what], { exact: true }).click();

/** The names answered, on to the preview: for a month with no unsure rows. */
export async function toPreview(page: Page, testInfo: TestInfo): Promise<void> {
  await goOn(page, testInfo);
  await expect(
    page.getByRole("heading", { name: messagesOf(testInfo).import.previewTitle }),
  ).toBeVisible();
}

/** The Import button, with its counts and month. */
export const importButton = (page: Page): Locator =>
  page.getByRole("button", { name: /^(Import|ייבוא) .*20\d\d$/ });

/** After Import: "… was imported". */
export const done = (page: Page): Locator =>
  page.getByRole("heading", { name: /(was imported|יובא)$/ });
