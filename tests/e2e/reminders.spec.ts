import type { Page, TestInfo } from "@playwright/test";

import { addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import { reminderDueNow, reminderOf, runJob, setHouseDefaultsOf } from "./notifications-browser";

// Spec 008, T013 and T014: choosing a reminder on the task and event forms,
// the house's defaults, and a reminder arriving (AC-4.1 – AC-4.3, AC-4.5).
// Each test has its own house, so changing its defaults touches no other
// test. A reminder on a locked phone: docs/pre-production-checks.md.

const TEXT = {
  he: {
    reminder: "תזכורת",
    dueOn: "תאריך יעד",
    appointment: "פגישה",
    allDay: "יום שלם",
    hourBefore: "שעה לפני",
    dayBefore: "יום לפני",
    theDayBefore: "יום קודם",
    twoDays: "יומיים לפני",
    week: "שבוע לפני",
    defaults: "ברירות מחדל להתראות",
    tasks: "משימות חדשות",
    save: "שמירה",
    saved: "ברירות המחדל נשמרו",
    remindTitle: "תזכורת:",
    markDone: "סימון כבוצעה",
  },
  en: {
    reminder: "Reminder",
    dueOn: "Due date",
    appointment: "Appointment",
    allDay: "All day",
    hourBefore: "1 hour before",
    dayBefore: "1 day before",
    theDayBefore: "The day before",
    twoDays: "2 days before",
    week: "1 week before",
    defaults: "Notification defaults",
    tasks: "New tasks",
    save: "Save",
    saved: "Defaults saved",
    remindTitle: "Reminder:",
    markDone: "Mark done",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Chooses an option of a segmented control (the type, the kind). */
const choose = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true }).locator("..").click();

/** The labels of a select's options. */
const optionsOf = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).locator("option").allTextContents();

test("008 AC-4.1 the task form starts from the house default", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Reminder form house", newcomer, outsider, language);
  await setHouseDefaultsOf(house.houseId, "week_before", "day_before");

  await signInTo(page, newcomer, "/tasks/new");
  await hydrated(page);
  const reminder = page.getByLabel(text.reminder, { exact: true });
  // A to-do without a due date has no reminder.
  await expect(reminder).toBeHidden();
  await page.getByLabel(text.dueOn, { exact: true }).fill("2030-03-10");
  await expect(reminder).toBeVisible();
  await expect(reminder).toHaveValue("week_before");
  // "1 hour before" only for an appointment, which has a time.
  expect(await optionsOf(page, text.reminder)).not.toContain(text.hourBefore);
  await choose(page, text.appointment);
  expect(await optionsOf(page, text.reminder)).toContain(text.hourBefore);
});

test("008 AC-4.3 the event form offers the event choices", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  await houseOfTwo("Reminder event house", newcomer, outsider, language);

  await signInTo(page, newcomer, "/events/new");
  await hydrated(page);
  const reminder = page.getByLabel(text.reminder, { exact: true });
  // A time slot: "1 hour before" and "The day before", starting at the day before.
  await expect(reminder).toHaveValue("day_before");
  const slot = await optionsOf(page, text.reminder);
  expect(slot).toContain(text.hourBefore);
  expect(slot).toContain(text.theDayBefore);
  // All day has no time: no "1 hour before".
  await choose(page, text.allDay);
  expect(await optionsOf(page, text.reminder)).not.toContain(text.hourBefore);
});

test("008 AC-4.5 an adult changes the house defaults", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Reminder defaults house", newcomer, outsider, language);
  const existing = await addTaskTo(house.houseId, {
    title: "Pay the gardener",
    dueOn: "2030-04-01",
  });

  // The adult (not the admin) opens House settings → Notification defaults.
  await signInTo(page, outsider, "/settings/house");
  await hydrated(page);
  await page.getByRole("link", { name: text.defaults }).click();
  await expect(page).toHaveURL(/\/settings\/house\/notifications$/);
  await hydrated(page);
  const tasks = page.getByRole("group", { name: text.tasks }).getByRole("combobox");
  await expect(tasks).toHaveValue("day_before");
  await tasks.selectOption("two_days_before");
  await page.getByRole("button", { name: text.save }).click();
  await expect(
    page.getByRole("region", { name: /התראות|Notifications/ }).getByText(text.saved),
  ).toBeVisible();

  // A new task starts there; the existing one keeps its own.
  await page.goto("/tasks/new");
  await hydrated(page);
  await page.getByLabel(text.dueOn, { exact: true }).fill("2030-03-10");
  await expect(page.getByLabel(text.reminder, { exact: true })).toHaveValue("two_days_before");
  expect(await reminderOf("tasks", existing)).toBe("day_before");
});

test("008 AC-4.2 a reminder at the time arrives and opens the task", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Reminder arrives house", newcomer, outsider, language);
  const taskId = await addTaskTo(house.houseId, {
    title: "Renew the car licence",
    dueOn: "2030-05-01",
    status: "accepted",
    assigneeId: house.adultId,
  });
  await reminderDueNow(taskId);
  await runJob(baseURL!, "tasks-reminders");

  // The adult it's for finds it in the list, and it opens the task with Done first.
  await signInTo(page, outsider, "/notifications");
  await hydrated(page);
  const row = page.getByTestId("notification-row").filter({ hasText: "Renew the car licence" });
  await expect(row).toContainText(text.remindTitle);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?from=notification`));
  await expect(page.getByRole("button", { name: text.markDone })).toBeVisible();
});
