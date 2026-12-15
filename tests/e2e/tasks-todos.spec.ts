import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import { addKidTo, addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, openNavigation, quickAdd, signInTo, toastsGone } from "./helpers";

// Spec 007, T006: to-dos on the screens — Tasks, the task form and the task
// page, "Task" in "+" and Tasks in the menu — on both phone profiles, in
// Hebrew and English.

const TEXT = {
  he: {
    tasks: "משימות",
    mine: "המשימות שלי",
    open: "משימות פתוחות",
    done: "בוצעו",
    title: "מה צריך לעשות?",
    dueOn: "תאריך יעד",
    assignee: "מי עושה",
    me: "אני",
    more: "פרטים נוספים",
    description: "תיאור",
    save: "שמירה",
    added: "המשימה נוספה",
    saved: "השינויים נשמרו",
    restored: "המשימה הוחזרה",
    take: "אני לוקח/ת",
    markDone: "סימון כבוצעה",
    undoDone: "בעצם לא בוצעה",
    cancel: "ביטול המשימה",
    edit: "עריכה",
    delete: "מחיקת המשימה",
    undo: "ביטול",
    deletedLink: "משימות שנמחקו",
    restore: "שחזור",
    statusAccepted: "אושרה",
    statusOpen: "פתוחה",
    cancelledMark: "בוטלה",
    overdue: "באיחור",
    openChip: "פתוחה",
    today: "היום",
    money: "כסף",
    costQuestion: "זה עלה משהו?",
    no: "לא",
  },
  en: {
    tasks: "Tasks",
    mine: "My tasks",
    open: "Open pool",
    done: "Done",
    title: "What needs doing?",
    dueOn: "Due date",
    assignee: "Who does it",
    me: "Me",
    more: "More details",
    description: "Description",
    save: "Save",
    added: "Task added",
    saved: "Changes saved",
    restored: "Task restored",
    take: "I'll take it",
    markDone: "Mark done",
    undoDone: "Not done after all",
    cancel: "Cancel task",
    edit: "Edit",
    delete: "Delete task",
    undo: "Undo",
    deletedLink: "Deleted tasks",
    restore: "Restore",
    statusAccepted: "Accepted",
    statusOpen: "Open",
    cancelledMark: "Cancelled",
    overdue: "Overdue",
    openChip: "Open",
    today: "Today",
    money: "Money",
    costQuestion: "Did this cost anything?",
    no: "No",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");
/** The list on the screen (My tasks, Open pool or Done). */
const list = (page: Page, name: string) => main(page).getByRole("list", { name });
/** A task's row in a list, by its title. */
const row = (page: Page, listName: string, title: string) =>
  list(page, listName).getByRole("listitem").filter({ hasText: title });

/** The toasts' region. */
const toasts = (page: Page) => page.getByRole("region", { name: /התראות|Notifications/ });

/** A day `count` days from today in Israel, as YYYY-MM-DD. */
function dayFromToday(count: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}

/** As shown on screen: day/month/year. */
const shown = (day: string) => day.split("-").reverse().join("/");

/** A phone of its own (a new browser context), with the project's device and language. */
async function phone(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale } =
    testInfo.project.use;
  return browser.newContext({
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    locale,
    baseURL: testInfo.project.use.baseURL,
  });
}

/** Fills the task form's title and saves it; waits until the form has gone back. */
async function saveForm(page: Page, text: (typeof TEXT)["en"], title?: string) {
  if (title !== undefined) await page.getByLabel(text.title).fill(title);
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(toasts(page).getByText(new RegExp(`${text.added}|${text.saved}`))).toBeVisible();
}

test("007 AC-1.5 '+' Task opens the form with the title focused and saves in one screen", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Quick task house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks?view=open", "/tasks");
  await hydrated(page);

  const started = Date.now();
  await quickAdd(page, "task");
  await expect(page).toHaveURL(/\/tasks\/new\?back=/);
  // The title is focused, with the date and who does it on the same screen.
  await expect(page.getByLabel(text.title)).toBeFocused();
  await expect(page.getByLabel(text.dueOn)).toBeVisible();
  await expect(page.getByLabel(text.assignee)).toBeVisible();
  await page.keyboard.type("Fix the sink");
  await page.getByLabel(text.dueOn).fill(dayFromToday(3));
  await saveForm(page, text);
  // Back where "+" was opened, in under 10 seconds (SC-001; the test's own steps included).
  await expect(page).toHaveURL(/\/tasks\?view=open$/);
  await expect(row(page, text.open, "Fix the sink")).toContainText(shown(dayFromToday(3)));
  expect(Date.now() - started).toBeLessThan(10_000);
});

test("007 AC-1.1 an adult adds a to-do with all its fields, and 007 AC-1.9 an edit shows in the list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("All fields house", newcomer, outsider, languageOf(testInfo));
  await addKidTo(house.houseId, "Noam");
  await signInTo(page, newcomer, "/tasks/new");
  await hydrated(page);

  await page.getByLabel(text.title).fill("Take Noam to the dentist");
  await page.getByLabel(text.dueOn).fill(dayFromToday(5));
  await page.getByRole("button", { name: text.more }).click();
  await page.getByRole("checkbox", { name: "Noam" }).click();
  await page.getByLabel(text.description).fill("Bring the forms\nand his card");
  await saveForm(page, text);

  await expect(page).toHaveURL(/\/tasks$/);
  await page.goto("/tasks?view=open");
  const added = row(page, text.open, "Take Noam to the dentist");
  await expect(added).toContainText("Noam");
  await expect(added).toContainText(shown(dayFromToday(5)));
  await added.getByRole("link").click();
  await expect(main(page)).toContainText("Bring the forms");
  await expect(main(page)).toContainText(house.adminName);

  // AC-1.9: an edit shows in the list.
  await page.getByRole("link", { name: text.edit }).click();
  await page.getByLabel(text.title).fill("Take Noam to the orthodontist");
  await saveForm(page, text);
  await expect(page.getByRole("heading", { name: "Take Noam to the orthodontist" })).toBeVisible();
  await page.goto("/tasks?view=open");
  await expect(row(page, text.open, "Take Noam to the orthodontist")).toBeVisible();
  await expect(row(page, text.open, "Take Noam to the dentist")).toHaveCount(0);
});

test("007 AC-1.2 a to-do with no assignee appears in the open pool for the other adult, and 007 AC-1.3 the other adult takes it and sees it in my tasks", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Open pool house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks/new");
  await hydrated(page);
  await saveForm(page, text, "Water the plants");

  const otherPhone = await phone(browser, testInfo);
  try {
    const other = await otherPhone.newPage();
    await signInTo(other, outsider, "/tasks?view=open", "/tasks");
    await hydrated(other);
    const waiting = row(other, text.open, "Water the plants");
    await expect(waiting).toContainText(text.openChip);
    // No confirmation step (AC-1.3).
    await waiting.getByRole("button", { name: text.take }).click();
    await expect(waiting).toHaveCount(0);
    await other.goto("/tasks");
    await expect(row(other, text.mine, "Water the plants")).toBeVisible();
  } finally {
    await otherPhone.close();
  }
});

test("007 AC-1.4 choosing me saves it accepted", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Accepted house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/tasks/new");
  await hydrated(page);
  await page.getByLabel(text.title).fill("Call the plumber");
  await page.getByLabel(text.assignee).selectOption({ label: text.me });
  await saveForm(page, text);
  await expect(row(page, text.mine, "Call the plumber")).toBeVisible();
  await row(page, text.mine, "Call the plumber").getByRole("link").click();
  await expect(main(page).getByText(text.statusAccepted, { exact: true })).toBeVisible();
});

test("007 AC-1.6 the task is marked done and moves to done; 007 AC-1.7 not done after all puts it back; 007 AC-1.8 a cancelled task shows in done as cancelled", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Done house", newcomer, outsider, languageOf(testInfo));
  // A task the other adult has: any adult may mark it done (AC-1.6).
  const theirs = await addTaskTo(house.houseId, {
    title: "Pay the gardener",
    status: "accepted",
    assigneeId: house.adultId,
  });
  const other = await addTaskTo(house.houseId, { title: "Paint the fence" });
  await signInTo(page, newcomer, `/tasks/${theirs}`);
  await hydrated(page);

  await page.getByRole("button", { name: text.markDone }).click();
  // "Did this cost anything?" (AC-8.1, tested in tasks-cost.spec.ts): no.
  await page
    .getByRole("alertdialog", { name: text.costQuestion })
    .getByRole("button", { name: text.no, exact: true })
    .click();
  await expect(page.getByRole("button", { name: text.undoDone })).toBeVisible();
  await page.goto("/tasks?view=done");
  await expect(row(page, text.done, "Pay the gardener")).toBeVisible();

  // AC-1.7: back to accepted, with the same assignee.
  await page.goto(`/tasks/${theirs}`);
  await page.getByRole("button", { name: text.undoDone }).click();
  await expect(page.getByRole("button", { name: text.markDone })).toBeVisible();
  await expect(main(page).getByText(text.statusAccepted, { exact: true })).toBeVisible();
  await expect(main(page)).toContainText(house.adultName);

  // AC-1.8: a cancelled task is in Done, marked "Cancelled", and no longer open.
  await page.goto(`/tasks/${other}`);
  await page.getByRole("button", { name: text.cancel }).click();
  await expect(page.getByRole("button", { name: text.markDone })).toHaveCount(0);
  await page.goto("/tasks?view=done");
  await expect(row(page, text.done, "Paint the fence")).toContainText(text.cancelledMark);
  await page.goto("/tasks?view=open");
  await expect(main(page).getByText("Paint the fence")).toHaveCount(0);
});

test("007 AC-1.10 delete, undo, delete again and restore from deleted", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Deleting house", newcomer, outsider, languageOf(testInfo));
  const task = await addTaskTo(house.houseId, { title: "Order firewood" });
  await signInTo(page, newcomer, `/tasks/${task}`);
  await hydrated(page);

  await page.getByRole("button", { name: text.delete }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.getByRole("button", { name: text.undo, exact: true }).click();
  await expect(toasts(page).getByText(text.restored)).toBeVisible();
  await page.goto("/tasks?view=open");
  await expect(row(page, text.open, "Order firewood")).toBeVisible();
  await toastsGone(page);

  await row(page, text.open, "Order firewood").getByRole("link").click();
  await page.getByRole("button", { name: text.delete }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.goto("/tasks?view=open");
  await expect(main(page).getByText("Order firewood")).toHaveCount(0);
  await page.getByRole("link", { name: text.deletedLink }).click();
  await main(page)
    .getByRole("listitem")
    .filter({ hasText: "Order firewood" })
    .getByRole("button", {
      name: text.restore,
    })
    .click();
  await expect(main(page).getByText("Order firewood")).toHaveCount(0);
  await page.goto("/tasks?view=open");
  await expect(row(page, text.open, "Order firewood")).toBeVisible();
});

test("007 AC-1.11 an overdue to-do is marked", async ({ page, newcomer, outsider }, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Overdue house", newcomer, outsider, languageOf(testInfo));
  await addTaskTo(house.houseId, { title: "Return the library books", dueOn: dayFromToday(-1) });
  await addTaskTo(house.houseId, { title: "Feed the cat", dueOn: dayFromToday(0) });
  await signInTo(page, newcomer, "/tasks?view=open", "/tasks");
  await expect(row(page, text.open, "Return the library books")).toContainText(text.overdue);
  await expect(row(page, text.open, "Feed the cat")).not.toContainText(text.overdue);
});

test("007 AC-4.5 Tasks comes after Today and before Money in the menu", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Menu house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/");
  await hydrated(page);
  const navigation = await openNavigation(page);
  const names = await navigation.getByRole("link").allInnerTexts();
  const at = (name: string) => names.findIndex((each) => each.trim() === name);
  expect(at(text.tasks)).toBe(at(text.today) + 1);
  expect(at(text.money)).toBe(at(text.tasks) + 1);
  await navigation.getByRole("link", { name: text.tasks, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks$/);
});
