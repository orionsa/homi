import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import { addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, openNavigation, signInTo } from "./helpers";

// Spec 007, T008: asking another adult and answering — "Waiting for my
// answer", Accept and Decline, and the count next to Tasks in the menu — on
// two phones, on both phone profiles, in Hebrew and English.

const TEXT = {
  he: {
    tasks: "משימות",
    mine: "המשימות שלי",
    open: "משימות פתוחות",
    waitingTitle: "מחכות לתשובה שלי",
    title: "מה צריך לעשות?",
    assignee: "מי עושה",
    save: "שמירה",
    edit: "עריכה",
    accept: "אישור",
    decline: "סירוב",
    reason: "למה? (לא חובה)",
    waitingFor: (name: string) => `מחכה ל${name}`,
    declinedBy: (name: string) => `${name} סירב/ה`,
    countLabel: /משימה אחת מחכה לתשובה שלך/,
  },
  en: {
    tasks: "Tasks",
    mine: "My tasks",
    open: "Open pool",
    waitingTitle: "Waiting for my answer",
    title: "What needs doing?",
    assignee: "Who does it",
    save: "Save",
    edit: "Edit",
    accept: "Accept",
    decline: "Decline",
    reason: "Why? (optional)",
    waitingFor: (name: string) => `Waiting for ${name}`,
    declinedBy: (name: string) => `Declined by ${name}`,
    countLabel: /1 task waiting for your answer/,
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");
const first = (name: string) => name.trim().split(/\s+/)[0]!;
const list = (page: Page, name: string) => main(page).getByRole("list", { name, exact: true });
const row = (page: Page, listName: string, title: string) =>
  list(page, listName).getByRole("listitem").filter({ hasText: title });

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

test("007 AC-2.1 a task assigned to the other adult shows waiting for them; 007 AC-2.7 the asker sees waiting for, without accept or decline; 007 AC-2.2 the other adult sees it first under waiting for my answer, and the menu count; 007 AC-2.3 accept moves it to my tasks", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(60_000);
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Asking house", newcomer, outsider, languageOf(testInfo));
  // The other adult already has a task of their own, listed after the waiting one.
  await addTaskTo(house.houseId, {
    title: "Their own task",
    status: "accepted",
    assigneeId: house.adultId,
  });

  await signInTo(page, newcomer, "/tasks/new");
  await hydrated(page);
  await page.getByLabel(text.title).fill("Take Noam to the dentist");
  await page.getByLabel(text.assignee).selectOption({ label: house.adultName });
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.goto("/tasks?view=open");
  // It's in no one's list yet: open the task from the other adult's side below.

  const otherPhone = await phone(browser, testInfo);
  try {
    const other = await otherPhone.newPage();
    await signInTo(other, outsider, "/tasks");
    await hydrated(other);
    // AC-2.2: "Waiting for my answer" comes first, with Accept and Decline.
    const headings = await main(other).getByRole("heading", { level: 2 }).allInnerTexts();
    expect(headings[0]).toBe(text.waitingTitle);
    const waiting = row(other, text.waitingTitle, "Take Noam to the dentist");
    await expect(waiting.getByRole("button", { name: text.accept })).toBeVisible();
    await expect(waiting.getByRole("button", { name: text.decline })).toBeVisible();
    // The menu's Tasks shows how many wait.
    const navigation = await openNavigation(other);
    await expect(navigation.getByRole("link", { name: new RegExp(text.tasks) })).toContainText("1");
    await expect(navigation.getByText(text.countLabel)).toBeAttached();
    await other.keyboard.press("Escape");

    // AC-2.1, AC-2.7: the asker sees whom it waits for, without Accept or Decline.
    const link = waiting.getByRole("link");
    const href = await link.getAttribute("href");
    await page.goto(href!);
    await expect(main(page)).toContainText(text.waitingFor(house.adultName));
    await expect(main(page).getByRole("button", { name: text.accept })).toHaveCount(0);
    await expect(main(page).getByRole("button", { name: text.decline })).toHaveCount(0);

    // AC-2.3: accept moves it to My tasks.
    await waiting.getByRole("button", { name: text.accept }).click();
    await expect(list(other, text.waitingTitle)).toHaveCount(0);
    await expect(row(other, text.mine, "Take Noam to the dentist")).toBeVisible();
    const after = await openNavigation(other);
    await expect(after.getByTestId("nav-count")).toHaveCount(0);
  } finally {
    await otherPhone.close();
  }
});

test("007 AC-2.4 decline with a reason puts it in the open pool; 007 AC-2.5 the asker sees declined by and the reason on the task and the open-pool row", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Declining house", newcomer, outsider, languageOf(testInfo));
  const task = await addTaskTo(house.houseId, {
    title: "Pick up the cake",
    status: "waiting",
    assigneeId: house.adultId,
    assignedBy: house.adminId,
  });

  const otherPhone = await phone(browser, testInfo);
  try {
    const other = await otherPhone.newPage();
    await signInTo(other, outsider, "/tasks");
    await hydrated(other);
    await row(other, text.waitingTitle, "Pick up the cake")
      .getByRole("button", { name: text.decline })
      .click();
    const sheet = other.getByRole("dialog");
    await sheet.getByLabel(text.reason).fill("I'm abroad that week");
    await sheet.getByRole("button", { name: text.decline }).click();
    await expect(sheet).toHaveCount(0);
    await expect(main(other).getByText("Pick up the cake")).toHaveCount(0);
  } finally {
    await otherPhone.close();
  }

  // The asker sees the decline and the reason on the open-pool row and on the task.
  await signInTo(page, newcomer, "/tasks?view=open", "/tasks");
  const declined = row(page, text.open, "Pick up the cake");
  await expect(declined).toContainText(text.declinedBy(first(house.adultName)));
  await expect(declined).toContainText("I'm abroad that week");
  await page.goto(`/tasks/${task}`);
  await expect(main(page)).toContainText(text.declinedBy(house.adultName));
  await expect(main(page)).toContainText("I'm abroad that week");
});

test("007 AC-2.6 reassigning an accepted task makes it waiting for the new adult", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Reassigning house", newcomer, outsider, languageOf(testInfo));
  // An accepted task of the admin's, given to the other adult.
  const task = await addTaskTo(house.houseId, {
    title: "Clean the gutters",
    status: "accepted",
    assigneeId: house.adminId,
  });
  await signInTo(page, newcomer, `/tasks/${task}/edit`);
  await hydrated(page);
  await page.getByLabel(text.assignee).selectOption({ label: house.adultName });
  await page.getByRole("button", { name: text.save, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task}$`));
  await expect(main(page)).toContainText(text.waitingFor(house.adultName));
  await page.goto("/tasks");
  await expect(main(page).getByText("Clean the gutters")).toHaveCount(0);
});
