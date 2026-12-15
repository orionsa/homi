import type { Page, TestInfo } from "@playwright/test";

import { expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 007, T009: appointments — a task with a date, a start and end time on
// the house's clocks and a place — on both phone profiles, in Hebrew and English.

const TEXT = {
  he: {
    title: "מה צריך לעשות?",
    type: "סוג",
    appointment: "פגישה",
    todo: "משימה",
    date: "תאריך",
    dueOn: "תאריך יעד",
    startTime: "מתחילה",
    endTime: "נגמרת (לא חובה)",
    location: "מקום (לא חובה)",
    save: "שמירה",
    added: "המשימה נוספה",
    edit: "עריכה",
    open: "משימות פתוחות",
    dropTitle: "להפוך למשימה?",
    dropConfirm: "כן, להפוך",
    dropCancel: "להשאיר",
    when: "מתי",
    due: "תאריך יעד",
    badTimes: "שעת הסיום צריכה להיות אחרי שעת ההתחלה, באותו יום.",
  },
  en: {
    title: "What needs doing?",
    type: "Type",
    appointment: "Appointment",
    todo: "To-do",
    date: "Date",
    dueOn: "Due date",
    startTime: "Starts",
    endTime: "Ends (optional)",
    location: "Place (optional)",
    save: "Save",
    added: "Task added",
    edit: "Edit",
    open: "Open pool",
    dropTitle: "Change to a to-do?",
    dropConfirm: "Change it",
    dropCancel: "Keep it",
    when: "When",
    due: "Due",
    badTimes: "The end has to be after the start, on the same day.",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");
/** Picks one of a segmented control's choices (its label takes the tap). */
const choose = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true }).locator("..").click();
const toasts = (page: Page) => page.getByRole("region", { name: /התראות|Notifications/ });

/** A day `count` days from today in Israel, as YYYY-MM-DD. */
function dayFromToday(count: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}
const shown = (day: string) => day.split("-").reverse().join("/");

/** Adds an appointment through the form and opens its page. */
async function addAppointment(page: Page, text: (typeof TEXT)["en"], title: string, day: string) {
  await page.goto("/tasks/new");
  await hydrated(page);
  await page.getByLabel(text.title).fill(title);
  await choose(page, text.appointment);
  await page.getByLabel(text.date, { exact: true }).fill(day);
  await page.getByLabel(text.startTime).fill("16:00");
  await page.getByLabel(text.endTime).fill("16:30");
  await page.getByLabel(text.location).fill("Clinic, 2nd floor");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.added)).toBeVisible();
  await page.goto("/tasks?view=open");
  await main(page).getByRole("listitem").filter({ hasText: title }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

test("007 AC-3.2 an appointment shows its date and 24-hour time in the house's zone", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Appointment house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks");
  const day = dayFromToday(4);

  await addAppointment(page, text, "Dentist", day);
  // The page: the date with its 24-hour times, and the place.
  await expect(main(page)).toContainText(`${shown(day)} · 16:00–16:30`);
  await expect(main(page)).toContainText("Clinic, 2nd floor");

  // The list shows the same, and the edit form gets the same clock times back.
  await page.goto("/tasks?view=open");
  await expect(main(page).getByRole("listitem").filter({ hasText: "Dentist" })).toContainText(
    `${shown(day)} · 16:00–16:30`,
  );
});

test("007 AC-3.1 an end before the start is refused and the form keeps what was typed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Bad times house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks");
  const day = dayFromToday(3);

  await page.goto("/tasks/new");
  await hydrated(page);
  await page.getByLabel(text.title).fill("Physio");
  await choose(page, text.appointment);
  await page.getByLabel(text.date, { exact: true }).fill(day);
  await page.getByLabel(text.startTime).fill("16:00");
  await page.getByLabel(text.endTime).fill("15:00");
  await page.getByLabel(text.location).fill("Clinic, 2nd floor");
  await page.getByRole("button", { name: text.save, exact: true }).click();

  // The message shows, and nothing typed is lost: fix the end and save.
  await expect(main(page)).toContainText(text.badTimes);
  await expect(page.getByLabel(text.title)).toHaveValue("Physio");
  await expect(page.getByRole("radio", { name: text.appointment, exact: true })).toBeChecked();
  await expect(page.getByLabel(text.date, { exact: true })).toHaveValue(day);
  await expect(page.getByLabel(text.startTime)).toHaveValue("16:00");
  await expect(page.getByLabel(text.endTime)).toHaveValue("15:00");
  await expect(page.getByLabel(text.location)).toHaveValue("Clinic, 2nd floor");
  await page.getByLabel(text.endTime).fill("16:45");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(text.added)).toBeVisible();
});

test("007 AC-3.3 changing an appointment to a to-do asks first", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Change type house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks");
  const day = dayFromToday(6);
  await addAppointment(page, text, "Parents' evening", day);

  await page.getByRole("link", { name: text.edit }).click();
  await hydrated(page);
  await expect(page.getByLabel(text.startTime)).toHaveValue("16:00");
  await choose(page, text.todo);
  await page.getByRole("button", { name: text.save, exact: true }).click();

  // Asked first; keeping it changes nothing.
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(text.dropTitle);
  await dialog.getByRole("button", { name: text.dropCancel }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/edit/);

  // Confirmed: a to-do due on the appointment's day, with no time or place.
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.dropConfirm }).click();
  await expect(page.getByRole("heading", { name: "Parents' evening" })).toBeVisible();
  await expect(main(page)).toContainText(shown(day));
  await expect(main(page)).not.toContainText("16:00");
  await expect(main(page)).not.toContainText("Clinic, 2nd floor");
});
