import { randomUUID } from "node:crypto";

import type { Page, TestInfo } from "@playwright/test";

import {
  addBillTo,
  addDefaultCategories,
  addDocumentTo,
  addTaskTo,
  cancelTaskIn,
  expect,
  expiryOf,
  houseOfTwo,
  linkRenewalTask,
  renewalTasksOf,
  test,
  type E2eHouse,
} from "./fixtures";
import { clearCookiesKeepingDesign, hydrated, isHebrew, signInTo } from "./helpers";
import { addNotificationTo, taskStatusOf } from "./notifications-browser";

// Spec 010, T003: a renewal task's words before its title, in the list, on
// Today, in the calendar and on its page, in the person's language, and the
// task page's link to its document. Documents have no screens yet, so the
// renewal tasks are written straight in the database.

const TEXT = {
  he: {
    renew: "חידוש:",
    carTest: "טסט:",
    document: "מסמך",
    all: "כל המשימות",
  },
  en: {
    renew: "Renew:",
    carTest: "Car test:",
    document: "Document",
    all: "All tasks",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");
const main = (page: Page) => page.getByRole("main");

/** Today in Israel, as YYYY-MM-DD. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

/** The words, then the name (kept in its own direction, so anything may sit between). */
const titled = (words: string, name: string) =>
  new RegExp(`${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\W*${name}`);

test("010 AC-4.5 a renewal task shows its kind's words in the list, on Today and in the calendar, in each person's language, and links to its document", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const language = languageOf(testInfo);
  const text = TEXT[language];
  const house = await houseOfTwo("Renewals house", newcomer, outsider, language);
  const insuranceDocument = randomUUID();
  const insurance = await addTaskTo(house.houseId, {
    title: "Car insurance",
    dueOn: today(),
    renewal: { documentId: insuranceDocument, kind: "renew" },
  });
  await addTaskTo(house.houseId, {
    title: "Mazda 3",
    dueOn: "2030-01-10",
    renewal: { documentId: randomUUID(), kind: "car_test" },
  });
  await addTaskTo(house.houseId, { title: "Fix the sink", dueOn: "2030-01-10" });

  // The list: the words before a renewal's name; an ordinary task as typed.
  await signInTo(page, newcomer, "/tasks?view=all", "/tasks");
  await hydrated(page);
  const list = main(page).getByRole("list", { name: text.all });
  await expect(list.getByRole("link", { name: titled(text.renew, "Car insurance") })).toBeVisible();
  await expect(list.getByRole("link", { name: titled(text.carTest, "Mazda 3") })).toBeVisible();
  const sink = list.getByRole("link", { name: /Fix the sink/ });
  await expect(sink).toBeVisible();
  await expect(sink).not.toContainText(text.renew);

  // Today: due today, so it's in Today's sections.
  await page.goto("/");
  await hydrated(page);
  await expect(
    main(page)
      .getByRole("link", { name: titled(text.renew, "Car insurance") })
      .first(),
  ).toBeVisible();

  // The calendar, on its due date.
  await page.goto("/tasks/calendar?date=2030-01-10");
  await hydrated(page);
  await expect(
    main(page)
      .getByRole("link", { name: titled(text.carTest, "Mazda 3") })
      .first(),
  ).toBeVisible();
  await expect(
    main(page)
      .getByRole("link", { name: /Fix the sink/ })
      .first(),
  ).not.toContainText(text.carTest);

  // Its page: the words in the title, and a link to its document.
  // No waiting for a quiet network here: the browser fetches the document's
  // page ahead, and that page comes with T008 (until then it's "not found").
  await page.goto(`/tasks/${insurance}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(text.renew);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Car insurance");
  await expect(main(page).getByText(text.document, { exact: true })).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Car insurance" })).toHaveAttribute(
    "href",
    `/documents/${insuranceDocument}`,
  );
});

// T016: "Renewal coming up" reaches the other adult (AC-9.1).
test("010 AC-9.1 the other adult sees Renewal coming up in their list, and tapping it opens the task", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const he = languageOf(testInfo) === "he";
  await houseOfTwo("Renewal notice house", newcomer, outsider, languageOf(testInfo));
  // The newcomer adds a document inside its renewal window: its task comes at once.
  await signInTo(page, newcomer, "/documents/new");
  await hydrated(page);
  await page.getByLabel(he ? "שם" : "Name", { exact: true }).fill("Car insurance");
  const expiresOn = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel(he ? "תאריך תפוגה" : "Expiry date").fill(expiresOn);
  await page.getByRole("button", { name: he ? "שמירה" : "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Car insurance" })).toBeVisible();
  await clearCookiesKeepingDesign(page.context());

  // The other adult has it in their list; the one who saved doesn't.
  await signInTo(page, outsider, "/notifications");
  await hydrated(page);
  const row = page.getByTestId("notification-row").filter({ hasText: "Car insurance" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(he ? "חידוש מתקרב" : "Renewal coming up");
  await expect(row).toContainText(
    he ? /חידוש: .*Car insurance.*, בתוקף עד/ : /Renew: .*Car insurance.*, expires/,
  );
  await row.click();
  await page.waitForURL(/\/tasks\/[0-9a-f-]{36}/);
  await expect(main(page)).toContainText("Car insurance");
});

// T020: "Renewed until?" after marking a renewal task done, the cost
// question skipped for a document with a bill, and the document asking for
// the new date, or offering to create the task again.

const RENEWED = {
  he: {
    markDone: "סימון כבוצעה",
    renewedTitle: "חודש עד מתי?",
    newDate: "תאריך תפוגה חדש",
    save: "שמירה",
    skip: "דילוג",
    saved: "תאריך התפוגה החדש נשמר",
    costQuestion: "זה עלה משהו?",
    no: "לא",
    enterDate: "חודש? הזינו את תאריך התפוגה החדש",
    saveDate: "שמירת התאריך החדש",
    notLater: "תאריך התפוגה החדש צריך להיות אחרי הנוכחי.",
    cancelledBy: "החידוש בוטל על ידי",
    recreate: "יצירת משימת החידוש מחדש",
    done: "בוצע",
  },
  en: {
    markDone: "Mark done",
    renewedTitle: "Renewed until?",
    newDate: "New expiry date",
    save: "Save",
    skip: "Skip",
    saved: "New expiry date saved",
    costQuestion: "Did this cost anything?",
    no: "No",
    enterDate: "Renewed? Enter the new expiry date",
    saveDate: "Save the new date",
    notLater: "The new expiry date has to be after the current one.",
    cancelledBy: "Renewal cancelled by",
    recreate: "Create the renewal task again",
    done: "Done",
  },
};

/** A day `count` days from today in Israel, as YYYY-MM-DD. */
const daysFromToday = (count: number) => {
  const day = new Date(`${today()}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
};

/**
 * A document inside its renewal window (expiring in 20 days) with its open
 * renewal task, as the app makes them: the task in the open pool, due on
 * the expiry date. `assigneeId` gives it to someone instead.
 */
async function renewalIn(
  house: E2eHouse,
  name: string,
  options: { billId?: string; assigneeId?: string } = {},
): Promise<{ documentId: string; taskId: string; expiresOn: string }> {
  const expiresOn = daysFromToday(20);
  const documentId = await addDocumentTo(house.houseId, {
    name,
    type: "insurance",
    expiresOn,
    billId: options.billId,
  });
  const taskId = await addTaskTo(house.houseId, {
    title: name,
    dueOn: expiresOn,
    status: options.assigneeId ? "accepted" : "open",
    assigneeId: options.assigneeId,
    renewal: { documentId, kind: "renew" },
  });
  await linkRenewalTask(documentId, taskId);
  return { documentId, taskId, expiresOn };
}

/** The sheet "Renewed until?". */
const renewedSheet = (page: Page, text: (typeof RENEWED)["en"]) =>
  page.getByRole("dialog", { name: text.renewedTitle });

/** Marks the task done on its page; "Renewed until?" opens. */
async function markDoneOn(page: Page, taskId: string, text: (typeof RENEWED)["en"]) {
  await page.goto(`/tasks/${taskId}`);
  await hydrated(page);
  await main(page).getByRole("button", { name: text.markDone, exact: true }).click();
  await expect(renewedSheet(page, text)).toBeVisible();
}

test("010 AC-5.1 marking a renewal done asks Renewed until? and the document takes the new date", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = RENEWED[languageOf(testInfo)];
  const house = await houseOfTwo("Renewed house", newcomer, outsider, languageOf(testInfo));
  const renewal = await renewalIn(house, "Home insurance");
  await signInTo(page, newcomer, `/tasks/${renewal.taskId}`);
  await markDoneOn(page, renewal.taskId, text);

  const newDate = daysFromToday(385);
  const sheet = renewedSheet(page, text);
  await sheet.getByLabel(text.newDate).fill(newDate);
  await sheet.getByRole("button", { name: text.save, exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => expiryOf(renewal.documentId)).toBe(newDate);
  // No bill: "Did this cost anything?" follows (spec 007).
  const cost = page.getByRole("alertdialog", { name: text.costQuestion });
  await expect(cost).toBeVisible();
  await cost.getByRole("button", { name: text.no }).click();

  // The document: no open task, the done one in its past renewals.
  expect((await renewalTasksOf(renewal.documentId)).map((task) => task.status)).toEqual(["done"]);
  await page.goto(`/documents/${renewal.documentId}`);
  await hydrated(page);
  await expect(main(page).getByText(text.enterDate)).toHaveCount(0);
  await expect(
    main(page).getByRole("list", {
      name: isHebrew(testInfo.project.use.locale) ? "חידושים קודמים" : "Past renewals",
    }),
  ).toBeVisible();
});

test("010 AC-5.2 a renewal whose document has a bill isn't asked Did this cost anything?; one without is", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = RENEWED[languageOf(testInfo)];
  const house = await houseOfTwo("Renewal cost house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const billId = await addBillTo(house.houseId, {
    name: "Car insurance bill",
    amount: 240000,
    category: "car",
    payerId: house.adminId,
    frequency: "yearly",
    firstDueOn: daysFromToday(20),
    isFixed: true,
  });
  const linked = await renewalIn(house, "Car insurance", { billId });
  const unlinked = await renewalIn(house, "Phone warranty");
  await signInTo(page, newcomer, `/tasks/${linked.taskId}`);

  // With a bill: after the date, no cost question.
  await markDoneOn(page, linked.taskId, text);
  await renewedSheet(page, text).getByLabel(text.newDate).fill(daysFromToday(385));
  await renewedSheet(page, text).getByRole("button", { name: text.save, exact: true }).click();
  await expect(renewedSheet(page, text)).toHaveCount(0);
  await expect(page.getByText(text.saved).first()).toBeVisible();
  await expect(page.getByRole("alertdialog", { name: text.costQuestion })).toHaveCount(0);

  // Without one: Skip, then the cost question.
  await markDoneOn(page, unlinked.taskId, text);
  await renewedSheet(page, text).getByRole("button", { name: text.skip }).click();
  await expect(page.getByRole("alertdialog", { name: text.costQuestion })).toBeVisible();
});

test("010 AC-5.3 after Skip, the list and the document ask for the new date, and it can be entered there", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = RENEWED[languageOf(testInfo)];
  const house = await houseOfTwo("Renewal skip house", newcomer, outsider, languageOf(testInfo));
  const renewal = await renewalIn(house, "Boiler warranty");
  await signInTo(page, newcomer, `/tasks/${renewal.taskId}`);
  await markDoneOn(page, renewal.taskId, text);
  await renewedSheet(page, text).getByRole("button", { name: text.skip }).click();
  await expect(renewedSheet(page, text)).toHaveCount(0);

  // The list row says so (in the new look the summary card links to it too, spec 012).
  await page.goto("/documents");
  await hydrated(page);
  await expect(
    main(page)
      .getByRole("listitem")
      .getByRole("link", { name: /Boiler warranty/ })
      .filter({ hasText: text.enterDate }),
  ).toBeVisible();

  // The document too, with a date field: an earlier date is refused, a later one saved.
  await page.goto(`/documents/${renewal.documentId}`);
  await hydrated(page);
  // (The list beside it, from 1024 px, says so too.)
  await expect(main(page).getByText(text.enterDate).first()).toBeVisible();
  await main(page).getByLabel(text.newDate).fill(daysFromToday(10));
  await main(page).getByRole("button", { name: text.saveDate }).click();
  await expect(main(page).getByText(text.notLater)).toBeVisible();
  expect(await expiryOf(renewal.documentId)).toBe(renewal.expiresOn);

  const newDate = daysFromToday(385);
  await main(page).getByLabel(text.newDate).fill(newDate);
  await main(page).getByRole("button", { name: text.saveDate }).click();
  await expect(main(page).getByText(text.enterDate)).toHaveCount(0);
  expect(await expiryOf(renewal.documentId)).toBe(newDate);
  // No new task for the old date: the new window starts in a year.
  expect(await renewalTasksOf(renewal.documentId)).toHaveLength(1);
});

test("010 AC-5.6 a cancelled renewal says who cancelled it, and Create again puts a new task in the open pool", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = RENEWED[languageOf(testInfo)];
  const house = await houseOfTwo("Renewal cancel house", newcomer, outsider, languageOf(testInfo));
  const renewal = await renewalIn(house, "Car licence");
  await cancelTaskIn(renewal.taskId, house.adultId);

  await signInTo(page, newcomer, `/documents/${renewal.documentId}`);
  await hydrated(page);
  const firstName = house.adultName.split(" ")[0]!;
  await expect(main(page).getByText(`${text.cancelledBy} ${firstName}`)).toBeVisible();
  await main(page).getByRole("button", { name: text.recreate }).click();
  await expect(main(page).getByRole("button", { name: text.recreate })).toHaveCount(0);

  const tasks = await renewalTasksOf(renewal.documentId);
  expect(tasks.map((task) => task.status)).toEqual(["cancelled", "open"]);
  expect((await taskStatusOf(tasks[1]!.id)).assignee_id).toBeNull();
});

test("010 AC-5.7 Done from a reminder doesn't ask for the date, and the document asks for it", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = RENEWED[languageOf(testInfo)];
  const house = await houseOfTwo(
    "Renewal reminder house",
    newcomer,
    outsider,
    languageOf(testInfo),
  );
  const renewal = await renewalIn(house, "Water heater warranty", { assigneeId: house.adminId });
  await addNotificationTo(house.houseId, house.adminId, {
    type: "task_reminder",
    params: { title: "Water heater warranty", on: renewal.expiresOn },
    link: `/tasks/${renewal.taskId}`,
    subject: { type: "task", id: renewal.taskId },
    actions: ["done"],
  });

  await signInTo(page, newcomer, "/notifications");
  await hydrated(page);
  const item = page
    .getByRole("listitem")
    .filter({
      has: page.getByTestId("notification-row").filter({ hasText: "Water heater warranty" }),
    })
    .first();
  await item.getByTestId("notification-buttons").getByRole("button", { name: text.done }).click();
  await expect.poll(async () => (await taskStatusOf(renewal.taskId)).status).toBe("done");
  await expect(renewedSheet(page, text)).toHaveCount(0);

  await page.goto(`/documents/${renewal.documentId}`);
  await hydrated(page);
  await expect(main(page).getByText(text.enterDate).first()).toBeVisible();
});
