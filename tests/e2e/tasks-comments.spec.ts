import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import { addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";

// Spec 007, T015: comments on a task — two adults writing, editing and
// deleting their own — on two phones, on both phone profiles, in Hebrew and
// English.

const TEXT = {
  he: {
    add: "הוספת תגובה",
    send: "שליחת תגובה",
    edited: "נערכה",
    edit: "עריכה",
    editLabel: "התגובה שלך",
    save: "שמירה",
    delete: "מחיקה",
  },
  en: {
    add: "Add a comment",
    send: "Comment",
    edited: "edited",
    edit: "Edit",
    editLabel: "Your comment",
    save: "Save",
    delete: "Delete",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const comments = (page: Page) => page.getByRole("main").getByTestId("task-comment");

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

/** Writes a comment on the task page that's open and waits for it to show. */
async function comment(page: Page, text: (typeof TEXT)["en"], body: string): Promise<void> {
  await page.getByLabel(text.add).fill(body);
  await page.getByRole("button", { name: text.send, exact: true }).click();
  await expect(comments(page).filter({ hasText: body })).toBeVisible();
  await expect(page.getByLabel(text.add)).toHaveValue("");
}

test("007 AC-7.1 two adults comment on a task", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(60_000);
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Commenting house", newcomer, outsider, languageOf(testInfo));
  const task = await addTaskTo(house.houseId, {
    title: "Fix the sink",
    status: "accepted",
    assigneeId: house.adminId,
  });

  await signInTo(page, newcomer, `/tasks/${task}`);
  await hydrated(page);
  await comment(page, text, "Need a new washer, buying one tomorrow");
  await expect(comments(page).first()).toContainText(house.adminName);

  const otherPhone = await phone(browser, testInfo);
  try {
    const other = await otherPhone.newPage();
    await signInTo(other, outsider, `/tasks/${task}`);
    await hydrated(other);
    await expect(comments(other).first()).toContainText("Need a new washer");
    await comment(other, text, "Thanks!");

    // Oldest first, each with its author's name.
    await page.reload();
    await expect(comments(page)).toHaveCount(2);
    await expect(comments(page).nth(0)).toContainText(house.adminName);
    await expect(comments(page).nth(0)).toContainText("Need a new washer");
    await expect(comments(page).nth(1)).toContainText(house.adultName);
    await expect(comments(page).nth(1)).toContainText("Thanks!");
  } finally {
    await otherPhone.close();
  }
});

test("007 AC-7.2 editing your own comment shows edited, and the other's can't be edited", async ({
  page,
  browser,
  newcomer,
  outsider,
}, testInfo) => {
  test.setTimeout(60_000);
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Editing house", newcomer, outsider, languageOf(testInfo));
  const task = await addTaskTo(house.houseId, { title: "Paint the fence" });

  const otherPhone = await phone(browser, testInfo);
  try {
    const other = await otherPhone.newPage();
    await signInTo(other, outsider, `/tasks/${task}`);
    await hydrated(other);
    await comment(other, text, "I can do Friday");
  } finally {
    await otherPhone.close();
  }

  await signInTo(page, newcomer, `/tasks/${task}`);
  await hydrated(page);
  await comment(page, text, "White or green?");

  // The other adult's comment has no Edit or Delete.
  const theirs = comments(page).filter({ hasText: "I can do Friday" });
  await expect(theirs.getByRole("button")).toHaveCount(0);

  // Editing your own marks it "edited".
  const mine = comments(page).filter({ hasText: "White or green?" });
  await expect(mine).not.toContainText(text.edited);
  await mine.getByRole("button", { name: text.edit }).click();
  await page.getByLabel(text.editLabel).fill("White, I think");
  await page.getByRole("button", { name: text.save, exact: true }).click();
  const edited = comments(page).filter({ hasText: "White, I think" });
  await expect(edited).toContainText(text.edited);

  // Deleting it asks first, then it's gone.
  await edited.getByRole("button", { name: text.delete }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: text.delete }).click();
  await expect(comments(page)).toHaveCount(1);
  await expect(comments(page).first()).toContainText("I can do Friday");
});
