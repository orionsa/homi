import type { Page, TestInfo } from "@playwright/test";

import en from "../../messages/en.json" with { type: "json" };
import he from "../../messages/he.json" with { type: "json" };
import { expect, houseOfTwo, occurrencesOf, test, type E2eOccurrence } from "./fixtures";
import { hydrated, isHebrew, signInTo, toastsGone } from "./helpers";

// Spec 007, T020: repeating tasks on the screens — the form's Repeat section
// with turns, "Just this one" and "From now on" when saving or deleting an
// occurrence, and bringing a "from now on" delete back from "Deleted" — on
// both phone profiles, in Hebrew and English. What the module does with each
// choice is tested in tests/integration/tasks-series*.test.ts.

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const textOf = (testInfo: TestInfo) => (languageOf(testInfo) === "he" ? he : en).tasks;

/** A day `days` from today, as YYYY-MM-DD; far enough ahead that no time zone makes it today. */
function daysAhead(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/** The next date on or after `from` that falls on `weekday` (0 = Sunday). */
function nextWeekday(from: string, weekday: number): string {
  const date = new Date(`${from}T00:00:00Z`);
  while (date.getUTCDay() !== weekday) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** A weekday's name as the form shows it. */
const weekday = (day: number, locale: string) =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2023, 0, 1 + day)),
  );

/** Fills the task form's quick part and opens "More details". */
async function startTask(page: Page, text: typeof en.tasks, title: string, dueOn: string) {
  await page.getByLabel(text.form.title).fill(title);
  await page.getByLabel(text.form.dueOn).fill(dueOn);
  await page.getByRole("button", { name: text.form.moreDetails }).click();
}

/** Adds a daily to-do from `first` through the form, done by the person. */
async function addDaily(page: Page, text: typeof en.tasks, title: string, first: string) {
  await page.goto("/tasks/new");
  await hydrated(page);
  await startTask(page, text, title, first);
  await page.getByLabel(text.form.assignee).selectOption({ label: text.form.me });
  await page.getByLabel(text.form.repeat).selectOption("daily");
  await page.getByRole("button", { name: text.form.save }).click();
  await expect(page.getByText(text.form.added, { exact: true })).toBeVisible();
  await toastsGone(page);
}

const on = (rows: E2eOccurrence[], day: string) =>
  rows.filter((row) => row.occursOn === day && !row.deleted);

test("007 AC-9.1 creating a weekly task rotating between two adults", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(90_000);
  const text = textOf(testInfo);
  const locale = languageOf(testInfo);
  const house = await houseOfTwo("Series house", newcomer, outsider, locale);
  const first = nextWeekday(daysAhead(3), 0);

  await signInTo(page, newcomer, "/tasks/new");
  await hydrated(page);
  await startTask(page, text, "Take out the trash", first);
  await page.getByLabel(text.form.repeat).selectOption("weekly");
  const days = page.getByRole("group", { name: text.form.weekdays });
  // Saving without a day says what's missing.
  await page.getByRole("button", { name: text.form.save }).click();
  await expect(page.getByText(text.form.weekdaysMissing, { exact: true })).toBeVisible();
  await days.getByRole("checkbox", { name: weekday(0, locale) }).click();
  await days.getByRole("checkbox", { name: weekday(3, locale) }).click();
  const turns = page.getByRole("group", { name: text.form.rotation });
  await turns.getByRole("checkbox", { name: text.form.me }).click();
  await turns.getByRole("checkbox", { name: house.adultName }).click();
  // Turns decide who does each date.
  await expect(page.getByLabel(text.form.assignee)).toBeDisabled();
  await page.getByRole("button", { name: text.form.save }).click();
  await expect(page.getByText(text.form.added, { exact: true })).toBeVisible();

  const rows = await occurrencesOf(house.houseId);
  expect(rows.length).toBeGreaterThan(10);
  expect(rows.slice(0, 4).map((row) => new Date(`${row.occursOn}T00:00:00Z`).getUTCDay())).toEqual([
    0, 3, 0, 3,
  ]);
  expect(rows.slice(0, 4).map((row) => row.assigneeId)).toEqual([
    house.adminId,
    house.adultId,
    house.adminId,
    house.adultId,
  ]);
  // The creator's own turns are accepted; the other adult's wait for them.
  expect(rows[0]!.status).toBe("accepted");
  expect(rows[1]!.status).toBe("waiting");

  // The task page says the rule in words, with who takes turns.
  await page.goto(`/tasks/${rows[0]!.id}`);
  const rule = page.getByText(new RegExp(weekday(0, locale)));
  await expect(rule).toContainText(weekday(3, locale));
  await expect(rule).toContainText(house.adminName);
  await expect(rule).toContainText(house.adultName);
});

test("007 AC-9.6 editing just this one and from now on", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(120_000);
  const text = textOf(testInfo);
  const house = await houseOfTwo("Series edit house", newcomer, outsider, languageOf(testInfo));
  const first = daysAhead(3);
  await signInTo(page, newcomer, "/tasks");
  await addDaily(page, text, "Water the plants", first);
  const before = await occurrencesOf(house.houseId);
  const [one, two, three, four] = before;

  // "Just this one": only the second date changes.
  await page.goto(`/tasks/${two!.id}/edit`);
  await hydrated(page);
  await page.getByLabel(text.form.title).fill("Water the plants well");
  await page.getByRole("button", { name: text.form.save }).click();
  const sheet = page.getByRole("dialog", { name: text.scope.saveTitle });
  await sheet.getByRole("button", { name: text.scope.one }).click();
  await expect(page.getByText(text.form.saved, { exact: true })).toBeVisible();
  await toastsGone(page);

  // "From now on" from the fourth: it and later ones change, earlier ones don't.
  await page.goto(`/tasks/${four!.id}/edit`);
  await hydrated(page);
  await page.getByLabel(text.form.title).fill("Water the garden");
  await page.getByRole("button", { name: text.form.save }).click();
  await sheet.getByRole("button", { name: text.scope.later }).click();
  await expect(page.getByText(text.form.saved, { exact: true })).toBeVisible();

  // A new date is for this one only: later dates come from the rule.
  await toastsGone(page);
  await page.goto(`/tasks/${three!.id}/edit`);
  await hydrated(page);
  await page.getByLabel(text.form.dueOn).fill(daysAhead(40));
  await page.getByRole("button", { name: text.form.save }).click();
  await expect(sheet.getByRole("button", { name: text.scope.later })).toBeDisabled();
  await expect(sheet.getByText(text.scope.laterDisabled)).toBeVisible();
  await page.keyboard.press("Escape");

  const after = await occurrencesOf(house.houseId);
  expect(on(after, one!.occursOn)[0]!.title).toBe("Water the plants");
  expect(on(after, two!.occursOn)[0]!.title).toBe("Water the plants well");
  expect(on(after, three!.occursOn)[0]!.title).toBe("Water the plants");
  expect(on(after, four!.occursOn)[0]!.title).toBe("Water the garden");
  expect(on(after, before[10]!.occursOn)[0]!.title).toBe("Water the garden");
  // Every date is there once.
  expect(new Set(after.filter((row) => !row.deleted).map((row) => row.occursOn)).size).toBe(
    after.filter((row) => !row.deleted).length,
  );
});

test("007 AC-9.7 deleting from now on and restoring it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(120_000);
  const text = textOf(testInfo);
  const house = await houseOfTwo("Series delete house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks");
  await addDaily(page, text, "Feed the cat", daysAhead(3));
  const before = (await occurrencesOf(house.houseId)).filter((row) => !row.deleted);
  const third = before[2]!;

  await page.goto(`/tasks/${third.id}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.actions.delete }).click();
  await page
    .getByRole("dialog", { name: text.scope.deleteTitle })
    .getByRole("button", { name: text.scope.later })
    .click();
  await expect(page.getByText(text.actions.deleted, { exact: true })).toBeVisible();
  await toastsGone(page);
  const left = (await occurrencesOf(house.houseId)).filter((row) => !row.deleted);
  expect(left.map((row) => row.occursOn)).toEqual([before[0]!.occursOn, before[1]!.occursOn]);

  // "Deleted" lists it once, with how many dates come back.
  await page.goto("/tasks/deleted");
  await hydrated(page);
  const item = page.getByRole("listitem").filter({ hasText: "Feed the cat" });
  await expect(item).toHaveCount(1);
  await item.getByRole("button", { name: text.deletedPage.restore }).click();
  await expect(page.getByText(text.deletedPage.restored, { exact: true })).toBeVisible();
  const back = (await occurrencesOf(house.houseId)).filter((row) => !row.deleted);
  expect(back.map((row) => row.occursOn)).toEqual(before.map((row) => row.occursOn));
});
