import { randomUUID } from "node:crypto";

import type { Browser, Page, TestInfo } from "@playwright/test";

import {
  addDefaultCategories,
  addShoppingTo,
  addTaskTo,
  expect,
  houseOfTwo,
  test,
  type E2eHouse,
  type E2eNewcomer,
} from "./fixtures";
import { hydrated, isHebrew, signInTo } from "./helpers";
import {
  addDeviceTo,
  addNotificationTo,
  endQuietHoursOf,
  pushedOf,
  queueOf,
  runJob,
  setHouseTimeZone,
} from "./notifications-browser";

// Spec 008, T015: what a person gets, and when (AC-5.2 – AC-5.7). Each test
// has its own house. Phones here are made up (HOMI_FAKE_PUSH): "pushed"
// means the app sent it to the person's device.

const TEXT = {
  he: {
    going: "מישהו יוצא לקניות",
    budgetAlerts: "התראות תקציב",
    renewals: "חידושים",
    sheetsExport: "ייצוא ל־Google Sheets",
    calendar: "סנכרון ל־Google Calendar",
    calendarStopped: "ה־Google Calendar שלך הפסיק להתעדכן",
    copyFailed: "לא הצלחנו לעדכן את הגיליון שלך מהומי",
    goingShopping: "אני יוצא/ת לקניות",
    isGoing: "יוצא/ת לקניות",
    everyDay: "כל יום",
    from: "משעה",
    until: "עד שעה",
    add: "הוספת שעות שקטות",
    remove: "הסרה",
    none: "אין שעות שקטות.",
    cancel: "ביטול המשימה",
    saved: "נשמר",
  },
  en: {
    going: "Someone is going shopping",
    budgetAlerts: "Budget alerts",
    renewals: "Renewals",
    sheetsExport: "Google Sheets export",
    calendar: "Google Calendar",
    calendarStopped: "Your Google Calendar stopped updating",
    copyFailed: "Your Homi spreadsheet couldn't be updated",
    goingShopping: "I'm going shopping",
    isGoing: "is going shopping",
    everyDay: "Every day",
    from: "From",
    until: "Until",
    add: "Add quiet hours",
    remove: "Remove",
    none: "No quiet hours.",
    cancel: "Cancel task",
    saved: "Saved",
  },
};

const languageOf = (testInfo: TestInfo) => (isHebrew(testInfo.project.use.locale) ? "he" : "en");

/** Chooses an option of a segmented control. */
const choose = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true }).locator("..").click();

/** "HH:MM" on a time zone's clocks, `minutes` from now. */
function clock(timeZone: string, minutes: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(Date.now() + minutes * 60_000));
}

/** Adds an "every day" quiet period on the person's settings screen. */
async function addEveryDay(page: Page, text: (typeof TEXT)["en"], from: string, until: string) {
  await choose(page, text.everyDay);
  await page.getByLabel(text.from, { exact: true }).fill(from);
  await page.getByLabel(text.until, { exact: true }).fill(until);
  await page.getByRole("button", { name: text.add }).click();
}

/** The admin taps "I'm going shopping" on Supermarket, in a browser of their own. */
async function adminGoesShopping(
  browser: Browser,
  testInfo: TestInfo,
  admin: E2eNewcomer,
  listId: string,
  text: (typeof TEXT)["en"],
) {
  const { viewport, userAgent, isMobile, hasTouch, locale, baseURL } = testInfo.project.use;
  const context = await browser.newContext({
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    locale,
    baseURL,
  });
  try {
    const page = await context.newPage();
    await signInTo(page, admin, `/shopping/lists/${listId}`);
    await hydrated(page);
    await page.getByRole("button", { name: text.goingShopping }).click();
    await expect(page.getByRole("button", { name: text.goingShopping })).toHaveCount(0);
  } finally {
    await context.close();
  }
}

/** A house with Supermarket, and the adult's phone. */
async function shoppingHouse(
  name: string,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
  testInfo: TestInfo,
): Promise<{ house: E2eHouse; listId: string }> {
  const house = await houseOfTwo(name, admin, adult, languageOf(testInfo));
  await addDefaultCategories(house.houseId);
  const list = await addShoppingTo(house.houseId);
  await addDeviceTo(house.houseId, house.adultId);
  return { house, listId: list.listId };
}

test("008 AC-5.2 a type turned off arrives in the list but not on the device", async ({
  page,
  browser,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, listId } = await shoppingHouse("Types house", newcomer, outsider, testInfo);

  // The adult turns "Someone is going shopping" off.
  await signInTo(page, outsider, "/profile/notifications");
  await hydrated(page);
  const going = page.getByRole("checkbox", { name: text.going });
  await expect(going).toBeChecked();
  await going.click();
  await expect(going).not.toBeChecked();
  await expect(
    page.getByRole("region", { name: /התראות|Notifications/ }).getByText(text.saved),
  ).toBeVisible();
  // Saved: still off after opening the page again.
  await page.reload();
  await hydrated(page);
  await expect(going).not.toBeChecked();

  await adminGoesShopping(browser, testInfo, newcomer, listId, text);
  await runJob(baseURL!, "notifications-send");
  const [row] = (await queueOf(house.adultId)).filter((each) => each.type === "going_shopping");
  // In the list, never pushed.
  expect(row).toMatchObject({ deliver_after: null });
  expect(await pushedOf(house.adultId)).not.toContain(row!.id);
  await page.goto("/notifications");
  await expect(page.getByTestId("notification-row").first()).toContainText(text.isGoing);
});

test("009 AC-2.9 Budget alerts appears in personal settings and can be turned off", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Budget alerts house", newcomer, outsider, languageOf(testInfo));
  await addDefaultCategories(house.houseId);

  // Locally the dashboard is released, so its setting is listed, on to start with.
  await signInTo(page, outsider, "/profile/notifications");
  await hydrated(page);
  const budgetAlerts = page.getByRole("checkbox", { name: text.budgetAlerts });
  await expect(budgetAlerts).toBeChecked();
  await budgetAlerts.click();
  await expect(budgetAlerts).not.toBeChecked();
  await expect(
    page.getByRole("region", { name: /התראות|Notifications/ }).getByText(text.saved),
  ).toBeVisible();
  await page.reload();
  await hydrated(page);
  await expect(budgetAlerts).not.toBeChecked();
});

test("010 AC-9.6 Renewals is in personal settings and can be turned off", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Renewals setting house", newcomer, outsider, languageOf(testInfo));
  // Locally documents are released, so "Renewals" is listed, on to start with.
  await signInTo(page, outsider, "/profile/notifications");
  await hydrated(page);
  const renewals = page.getByRole("checkbox", { name: text.renewals, exact: true });
  await expect(renewals).toBeChecked();
  await renewals.click();
  await expect(renewals).not.toBeChecked();
  await expect(
    page.getByRole("region", { name: /התראות|Notifications/ }).getByText(text.saved),
  ).toBeVisible();
  await page.reload();
  await hydrated(page);
  await expect(renewals).not.toBeChecked();
  await renewals.click();
  await expect(renewals).toBeChecked();
});

test("011 AC-4.4 Google Sheets export can be turned off and still shows in the list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Sheets setting", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/profile/notifications");
  await hydrated(page);
  const setting = page.getByRole("checkbox", { name: text.sheetsExport, exact: true });
  await expect(setting).toBeChecked();
  await setting.click();
  await expect(page.getByText(text.saved).first()).toBeVisible();
  await page.reload();
  await expect(setting).not.toBeChecked();

  await addNotificationTo(house.houseId, house.adminId, {
    type: "sheets_export_failed",
    link: "/money/export",
  });
  await page.goto("/notifications");
  await page.getByText(text.copyFailed).click();
  await expect(page).toHaveURL(/\/money\/export\?/);
});

test("013 AC-5.5 Google Calendar can be turned off and still shows in the list", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Calendar setting", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, newcomer, "/profile/notifications");
  await hydrated(page);
  const setting = page.getByRole("checkbox", { name: text.calendar, exact: true });
  await expect(setting).toBeChecked();
  await setting.click();
  await expect(page.getByText(text.saved).first()).toBeVisible();
  await page.reload();
  await expect(setting).not.toBeChecked();

  await addNotificationTo(house.houseId, house.adminId, {
    type: "calendar_sync_stopped",
    link: "/profile/google-calendar",
  });
  await page.goto("/notifications");
  await page.getByText(text.calendarStopped).click();
  await expect(page).toHaveURL(/\/profile\/google-calendar\?/);
});

test("008 AC-5.3 a quiet period is added and removed", async ({
  page,
  newcomer,
  outsider,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  await houseOfTwo("Quiet house", newcomer, outsider, languageOf(testInfo));
  await signInTo(page, outsider, "/profile/notifications");
  await hydrated(page);
  await expect(page.getByText(text.none)).toBeVisible();

  await addEveryDay(page, text, "22:00", "07:00");
  const period = page.getByTestId("quiet-period");
  await expect(period).toHaveCount(1);
  await expect(period).toContainText("22:00–07:00");
  await expect(period).toContainText(text.everyDay);

  await period.getByRole("button", { name: text.remove }).click();
  await expect(page.getByTestId("quiet-period")).toHaveCount(0);
  await expect(page.getByText(text.none)).toBeVisible();
});

test("008 AC-5.4 a notification during quiet hours arrives when they end", async ({
  page,
  browser,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const { house, listId } = await shoppingHouse("Quiet now house", newcomer, outsider, testInfo);
  // Quiet hours from an hour ago to an hour from now, on the house's clocks.
  await signInTo(page, outsider, "/profile/notifications");
  await hydrated(page);
  await addEveryDay(page, text, clock("Asia/Jerusalem", -60), clock("Asia/Jerusalem", 60));
  await expect(page.getByTestId("quiet-period")).toHaveCount(1);

  await adminGoesShopping(browser, testInfo, newcomer, listId, text);
  const [row] = (await queueOf(house.adultId)).filter((each) => each.type === "going_shopping");
  // In the list at once; its phone notification waits for the end.
  await page.goto("/notifications");
  await expect(page.getByTestId("notification-row").first()).toContainText(text.isGoing);
  expect(row!.deliver_after!.getTime()).toBeGreaterThan(Date.now() + 30 * 60_000);
  await runJob(baseURL!, "notifications-send");
  expect(await pushedOf(house.adultId)).not.toContain(row!.id);

  // When they end, it goes.
  await endQuietHoursOf(house.adultId);
  await runJob(baseURL!, "notifications-send");
  expect(await pushedOf(house.adultId)).toContain(row!.id);
});

test("008 AC-5.5 four waiting arrive as one", async ({ newcomer, outsider, baseURL }, testInfo) => {
  const house = await houseOfTwo("Bundle house", newcomer, outsider, languageOf(testInfo));
  await addDeviceTo(house.houseId, house.adultId);
  // Four waited for quiet hours, which have just ended.
  const waited: string[] = [];
  for (const title of ["One", "Two", "Three", "Four"]) {
    waited.push(
      await addNotificationTo(house.houseId, house.adultId, {
        type: "task_asked",
        actorMemberId: house.adminId,
        params: { title },
        link: "/tasks",
        subject: { type: "task", id: randomUUID() },
        deliverAfter: new Date(Date.now() + 60 * 60_000),
      }),
    );
  }
  await endQuietHoursOf(house.adultId);
  await runJob(baseURL!, "notifications-send");

  const rows = await queueOf(house.adultId);
  const summary = rows.find((row) => row.type === "summary");
  expect(summary?.params).toEqual({ count: 4 });
  // One phone notification, the summary; the four stay in the list.
  expect(await pushedOf(house.adultId)).toEqual([summary!.id]);
  expect(rows.filter((row) => waited.includes(row.id))).toHaveLength(4);
});

test("008 AC-5.6 a task taken back during quiet hours isn't pushed", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const text = TEXT[languageOf(testInfo)];
  const house = await houseOfTwo("Taken back house", newcomer, outsider, languageOf(testInfo));
  await addDeviceTo(house.houseId, house.adultId);
  const taskId = await addTaskTo(house.houseId, {
    title: "Fix the shutter",
    status: "waiting",
    assigneeId: house.adultId,
    assignedBy: house.adminId,
  });
  // "Asked you to take", waiting for the adult's quiet hours.
  const asked = await addNotificationTo(house.houseId, house.adultId, {
    type: "task_asked",
    actorMemberId: house.adminId,
    params: { title: "Fix the shutter" },
    link: `/tasks/${taskId}`,
    subject: { type: "task", id: taskId },
    actions: ["accept", "decline"],
    deliverAfter: new Date(Date.now() + 60 * 60_000),
  });

  // The admin cancels the task before the quiet hours end.
  await signInTo(page, newcomer, `/tasks/${taskId}`);
  await hydrated(page);
  await page.getByRole("button", { name: text.cancel }).click();
  await expect(page.getByRole("button", { name: text.cancel })).toHaveCount(0);

  await endQuietHoursOf(house.adultId);
  await runJob(baseURL!, "notifications-send");
  expect(await pushedOf(house.adultId)).not.toContain(asked);
  // Still in the list.
  expect((await queueOf(house.adultId)).map((row) => row.id)).toContain(asked);
});

test.describe("in another time zone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("008 AC-5.7 quiet periods are shown in the house's time", async ({
    page,
    newcomer,
    outsider,
  }, testInfo) => {
    const text = TEXT[languageOf(testInfo)];
    const house = await houseOfTwo("Zone house", newcomer, outsider, languageOf(testInfo));
    await setHouseTimeZone(house.houseId, "Europe/London");
    await signInTo(page, outsider, "/profile/notifications");
    await hydrated(page);
    // The house's zone is named, and the times stay as set, whatever the phone's own zone.
    await expect(page.getByText("Europe/London")).toBeVisible();
    await addEveryDay(page, text, "23:00", "06:30");
    await expect(page.getByTestId("quiet-period")).toContainText("23:00–06:30");
    await page.reload();
    await expect(page.getByTestId("quiet-period")).toContainText("23:00–06:30");
  });
});
