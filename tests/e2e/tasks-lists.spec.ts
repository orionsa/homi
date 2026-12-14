import type { Page, TestInfo } from "@playwright/test";

import { addKidTo, addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 007, T010: "All tasks", its filters and what each row shows, on both
// phone profiles, in Hebrew and English.

const TEXT = {
  he: {
    all: "כל המשימות",
    forWhom: "בשביל מי",
    type: "סוג",
    appointment: "פגישה",
    todo: "משימה",
    clear: "ניקוי הסינון",
    open: "פתוחה",
  },
  en: {
    all: "All tasks",
    forWhom: "For whom",
    type: "Type",
    appointment: "Appointment",
    todo: "To-do",
    clear: "Clear filters",
    open: "Open",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const rows = (page: Page, listName: string) =>
  page.getByRole("main").getByRole("list", { name: listName }).getByRole("listitem");

/** A day `count` days from today in Israel, as YYYY-MM-DD. */
function dayFromToday(count: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}
const shown = (day: string) => day.split("-").reverse().join("/");
/** A UTC time as Israel's clocks show it, 24-hour. */
const israelTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

test("007 AC-4.3 filtering all tasks by for whom and type, then clearing", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Filters house", newcomer, outsider, languageOf(testInfo));
  const noam = await addKidTo(house.houseId, "Noam");
  await addTaskTo(house.houseId, {
    title: "Noam's dentist",
    startsAt: `${dayFromToday(2)}T07:00:00Z`,
    forWhom: [noam],
  });
  await addTaskTo(house.houseId, {
    title: "Noam's homework",
    dueOn: dayFromToday(3),
    forWhom: [noam],
  });
  await addTaskTo(house.houseId, { title: "Fix the sink", dueOn: dayFromToday(1) });

  await signInTo(page, newcomer, "/tasks?view=all", "/tasks");
  await hydrated(page);
  await expect(rows(page, text.all)).toHaveCount(3);

  await page.getByLabel(text.forWhom, { exact: true }).selectOption({ label: "Noam" });
  await expect(page).toHaveURL(new RegExp(`for=${noam}`));
  await expect(rows(page, text.all)).toHaveCount(2);
  await hydrated(page);
  await page.getByLabel(text.type, { exact: true }).selectOption("appointment");
  await expect(page).toHaveURL(/type=appointment/);
  await expect(rows(page, text.all)).toHaveCount(1);
  await expect(rows(page, text.all)).toContainText("Noam's dentist");

  // Back keeps the filters the page had.
  await page.goBack();
  await expect(page).not.toHaveURL(/type=/);
  await expect(rows(page, text.all)).toHaveCount(2);
  await expect(page.getByLabel(text.forWhom, { exact: true })).toHaveValue(noam);

  // One tap clears them all.
  await page.getByRole("link", { name: text.clear }).click();
  await expect(page).toHaveURL(/\/tasks\?view=all$/);
  await expect(rows(page, text.all)).toHaveCount(3);
  await expect(page.getByRole("link", { name: text.clear })).toHaveCount(0);
});

test("007 AC-4.4 a row shows title, type, when, assignee and for whom", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Rows house", newcomer, outsider, languageOf(testInfo));
  const noam = await addKidTo(house.houseId, "Noam");
  const day = dayFromToday(4);
  const startsAt = `${day}T13:00:00Z`;
  const endsAt = `${day}T13:30:00Z`;
  await addTaskTo(house.houseId, {
    title: "Noam's checkup",
    startsAt,
    endsAt,
    status: "accepted",
    assigneeId: house.adminId,
    forWhom: [noam],
  });
  await addTaskTo(house.houseId, { title: "Buy a lamp", dueOn: day });

  await signInTo(page, newcomer, "/tasks?view=all", "/tasks");
  const appointment = rows(page, text.all).filter({ hasText: "Noam's checkup" });
  await expect(appointment).toContainText(text.appointment);
  await expect(appointment).toContainText(
    `${shown(day)} · ${israelTime(startsAt)}–${israelTime(endsAt)}`,
  );
  await expect(appointment).toContainText(house.adminName.split(" ")[0] ?? house.adminName);
  await expect(appointment).toContainText("Noam");

  const todo = rows(page, text.all).filter({ hasText: "Buy a lamp" });
  await expect(todo).toContainText(text.todo);
  await expect(todo).toContainText(shown(day));
  await expect(todo).toContainText(text.open);
});
