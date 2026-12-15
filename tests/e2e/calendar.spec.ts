import type { Page, TestInfo } from "@playwright/test";

import {
  addEventTo,
  addTaskTo,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 007, T013: the calendar at /tasks/calendar — week and month, moving
// between them, bars across days, opening what's on it and a busy day's
// "+N more" — on both phone profiles, in Hebrew and English, and the week's
// seven columns at computer size.

const TEXT = {
  he: {
    calendar: "לוח שנה",
    week: "שבוע",
    month: "חודש",
    today: "היום",
    previousWeek: "השבוע הקודם",
    nextWeek: "השבוע הבא",
    previousMonth: "החודש הקודם",
    nextMonth: "החודש הבא",
    open: "פתוחה",
    more: (count: number) => `עוד ${count}+`,
    close: "סגירה",
  },
  en: {
    calendar: "Calendar",
    week: "Week",
    month: "Month",
    today: "Today",
    previousWeek: "Previous week",
    nextWeek: "Next week",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    open: "Open",
    more: (count: number) => `+${count} more`,
    close: "Close",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");
const shown = (day: string) => day.split("-").reverse().join("/");
const weekdayOf = (day: string, language: "he" | "en") =>
  new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
const monthName = (month: string, language: "he" | "en") =>
  new Intl.DateTimeFormat(language, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

/** Today in Israel, as YYYY-MM-DD. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

/** The week's days on the page (a list, Sunday first). */
const weekDays = (page: Page) =>
  main(page)
    .getByRole("list", { name: /^(Week of|השבוע של)/ })
    .locator(":scope > li");

/**
 * The house's week of Sunday 6 January 2030: an appointment the admin has
 * (16:00 in Israel is 14:00 UTC), an open one, a to-do, and a vacation from
 * Tuesday to Friday.
 */
async function seedWeek(house: E2eHouse) {
  return {
    dentist: await addTaskTo(house.houseId, {
      title: "Dentist",
      status: "accepted",
      assigneeId: house.adminId,
      startsAt: "2030-01-08T14:00:00Z",
      endsAt: "2030-01-08T14:30:00Z",
    }),
    meeting: await addTaskTo(house.houseId, {
      title: "Parents meeting",
      startsAt: "2030-01-09T17:00:00Z",
    }),
    sink: await addTaskTo(house.houseId, { title: "Fix the sink", dueOn: "2030-01-10" }),
    vacation: await addEventTo(house.houseId, {
      title: "Vacation",
      startOn: "2030-01-08",
      endOn: "2030-01-11",
    }),
  };
}

async function openCalendar(page: Page, login: E2eNewcomer, query: string) {
  await signInTo(page, login, "/tasks/calendar");
  await page.goto(`/tasks/calendar${query}`);
  await hydrated(page);
}

test("007 AC-5.1 switching week and month, previous, next and today", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Calendar house", newcomer, outsider, language);
  await seedWeek(house);

  // Tasks → Calendar.
  await signInTo(page, newcomer, "/tasks");
  await main(page).getByRole("link", { name: text.calendar }).click();
  await expect(page).toHaveURL(/\/tasks\/calendar$/);

  // The week of 6 January 2030, starting on Sunday, with what's on it.
  await page.goto("/tasks/calendar?date=2030-01-08");
  await hydrated(page);
  await expect(main(page)).toContainText(`${shown("2030-01-06")} – ${shown("2030-01-12")}`);
  await expect(weekDays(page)).toHaveCount(7);
  await expect(weekDays(page).first()).toContainText(weekdayOf("2030-01-06", language));
  await expect(weekDays(page).first()).toContainText(shown("2030-01-06"));
  const tuesday = weekDays(page).nth(2);
  await expect(tuesday.getByRole("link", { name: /Dentist/ })).toContainText("16:00–16:30");
  const wednesday = weekDays(page).nth(3);
  await expect(wednesday.getByRole("link", { name: /Parents meeting/ })).toContainText(text.open);
  await expect(
    weekDays(page)
      .nth(4)
      .getByRole("link", { name: /Fix the sink/ }),
  ).toBeVisible();

  // Next and previous week.
  await main(page).getByRole("link", { name: text.nextWeek }).click();
  await expect(page).toHaveURL(/date=2030-01-13/);
  await expect(main(page)).toContainText(`${shown("2030-01-13")} – ${shown("2030-01-19")}`);
  await main(page).getByRole("link", { name: text.previousWeek }).click();
  await expect(page).toHaveURL(/date=2030-01-06/);
  await main(page).getByRole("link", { name: text.previousWeek }).click();
  await expect(page).toHaveURL(/date=2029-12-30/);
  await expect(main(page)).toContainText(`${shown("2029-12-30")} – ${shown("2030-01-05")}`);

  // The month of that day, then the next month.
  await main(page).getByRole("link", { name: text.month, exact: true }).click();
  await expect(page).toHaveURL(/view=month&date=2029-12-30/);
  await expect(
    main(page).getByRole("region", { name: monthName("2029-12", language) }),
  ).toBeVisible();
  await main(page).getByRole("link", { name: text.nextMonth }).click();
  await expect(page).toHaveURL(/view=month&date=2030-01-01/);
  await expect(
    main(page).getByRole("region", { name: monthName("2030-01", language) }),
  ).toBeVisible();
  await main(page).getByRole("link", { name: text.previousMonth }).click();
  await expect(
    main(page).getByRole("region", { name: monthName("2029-12", language) }),
  ).toBeVisible();

  // Back to today: this month, with today marked; then this week.
  await main(page).getByRole("link", { name: text.today, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\/calendar\?view=month$/);
  await expect(
    main(page).getByRole("region", { name: monthName(today().slice(0, 7), language) }),
  ).toBeVisible();
  await expect(main(page).locator('[aria-current="date"]')).toHaveCount(1);
  await main(page).getByRole("link", { name: text.week, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\/calendar$/);
  await expect(main(page).locator('li[aria-current="date"]')).toContainText(shown(today()));
});

test("007 AC-5.4 a multi-day event is a bar across its days", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const house = await houseOfTwo("Calendar bars house", newcomer, outsider, language);
  await seedWeek(house);
  await openCalendar(page, newcomer, "?date=2030-01-06");

  // On a phone each day lists it: Tuesday to Friday, not Monday or Saturday.
  const vacationOn = (index: number) =>
    weekDays(page)
      .nth(index)
      .getByRole("link", { name: /Vacation/ });
  for (const index of [2, 3, 4, 5]) await expect(vacationOn(index)).toBeVisible();
  for (const index of [1, 6]) await expect(vacationOn(index)).toHaveCount(0);

  // On a computer the week is seven columns side by side, and the bar's
  // pieces sit on one line, each starting where the last one ends.
  await page.setViewportSize({ width: 1440, height: 900 });
  const tops = await weekDays(page).evaluateAll((days) =>
    days.map((day) => Math.round(day.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  const pieces = await Promise.all(
    [2, 3, 4, 5].map(async (index) => (await vacationOn(index).boundingBox())!),
  );
  expect(new Set(pieces.map((piece) => Math.round(piece.y))).size).toBe(1);
  const byX = [...pieces].sort((a, b) => a.x - b.x);
  for (let index = 1; index < byX.length; index += 1) {
    expect(
      Math.abs(byX[index]!.x - (byX[index - 1]!.x + byX[index - 1]!.width)),
    ).toBeLessThanOrEqual(2);
  }
});

test("007 AC-5.5 tapping an item opens it", async ({ page, newcomer, outsider }, testInfo) => {
  const language = languageOf(testInfo);
  const house = await houseOfTwo("Calendar open house", newcomer, outsider, language);
  const seeded = await seedWeek(house);
  await openCalendar(page, newcomer, "?date=2030-01-06");

  await weekDays(page)
    .nth(2)
    .getByRole("link", { name: /Dentist/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${seeded.dentist}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Dentist" })).toBeVisible();

  await page.goBack();
  await weekDays(page)
    .nth(2)
    .getByRole("link", { name: /Vacation/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/events/${seeded.vacation}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Vacation" })).toBeVisible();
});

test("007 AC-5.6 a busy day shows how many more and lists them", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Calendar busy house", newcomer, outsider, language);
  const titles = ["Groceries", "Trash", "Book the hotel", "Call grandma"];
  const ids: string[] = [];
  for (const title of titles)
    ids.push(await addTaskTo(house.houseId, { title, dueOn: "2030-01-15" }));
  await openCalendar(page, newcomer, "?view=month&date=2030-01-15");

  // Two fit; the day says how many more.
  const day = main(page).getByRole("button", {
    name: new RegExp(`${weekdayOf("2030-01-15", language)} ${shown("2030-01-15")}`),
  });
  await expect(day).toContainText(text.more(2));

  // Tapping the day lists all four; each opens its task.
  await day.click();
  const sheet = page.getByRole("dialog");
  for (const title of titles)
    await expect(sheet.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await sheet.getByRole("link", { name: /Call grandma/ }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${ids[3]}$`));
});
