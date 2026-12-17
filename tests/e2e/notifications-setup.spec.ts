import type { Page, TestInfo } from "@playwright/test";

import { SEED_HOUSES } from "../../scripts/seed.ts";
import { expect, test, type E2eNewcomer } from "./fixtures";
import { hydrated, isHebrew, openAsMember, signInTo, signOutFromNavigation } from "./helpers";
import {
  devicesOf,
  fakeNotifications,
  finishNotificationsStep,
  notificationsOf,
} from "./notifications-browser";

// Spec 008, T006: turning on notifications (AC-1.1–AC-1.6, AC-6.3; research
// R12). The browser's push subscription is a stand-in and the server's push
// service a fake (tests/e2e/notifications-browser.ts, HOMI_FAKE_PUSH): nothing
// is sent to Google or Apple. Allowing needs Chromium's notifications, so
// those tests run on the Android projects; the iPhone projects check what an
// iPhone in the browser sees.

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;

/** A text in the member's language (the project's). */
const say = (testInfo: TestInfo, he: string, en: string) =>
  isHebrew(testInfo.project.use.locale) ? he : en;

const isAndroid = (testInfo: TestInfo) => testInfo.project.name.startsWith("phone-android");

async function createHouse(page: Page, newcomer: E2eNewcomer, name: string) {
  await signInTo(page, newcomer, "/new-house");
  await page.getByLabel("שם הבית").fill(name);
  await page.getByRole("button", { name: "המשך", exact: true }).click();
  await page.waitForURL("**/setup/you");
}

test("008 AC-1.1 the guided steps end with install and notifications, and it can be skipped", async ({
  page,
  newcomer,
}) => {
  // A new house's admin: after Shopping comes the last step (in Hebrew, as a new member starts).
  await createHouse(page, newcomer, "בית ההתראות");
  await page.goto("/setup/shopping");
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL("**/setup/notifications");
  await hydrated(page);
  await expect(page.getByText("שלב 6 מתוך 6")).toBeVisible();
  await expect(page.getByRole("heading", { name: "התקנה והתראות", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "באייפון", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "באנדרואיד", level: 2 })).toBeVisible();

  // Skip goes home; the step stays on the checklist.
  await page.getByRole("link", { name: "דילוג בינתיים" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(
    page.getByRole("region", { name: "להשלים את ההגדרה" }).getByRole("link", {
      name: "להתקין ולהפעיל התראות",
    }),
  ).toBeVisible();
});

test("008 AC-1.1 a member who joined goes from their own step to install and notifications", async ({
  page,
  member,
}, testInfo) => {
  await openAsMember(page, member, "/setup/you");
  await hydrated(page);
  await page
    .getByRole("button", { name: say(testInfo, "שמירה והמשך", "Save and continue") })
    .click();
  await page.waitForURL("**/setup/notifications");
  await expect(
    page.getByRole("heading", {
      name: say(testInfo, "התקנה והתראות", "Install and notifications"),
      level: 1,
    }),
  ).toBeVisible();
  // Not numbered: a member who joined never saw numbered steps.
  await expect(page.getByText(/שלב \d|Step \d/)).toHaveCount(0);
});

test("008 AC-1.3 allow, then the test notification is sent", async ({
  page,
  context,
  member,
}, testInfo) => {
  test.skip(!isAndroid(testInfo), "Allowing notifications needs Chromium (the Android projects)");
  const { endpoint } = await fakeNotifications(context, "granted");
  await openAsMember(page, member, "/setup/notifications");
  await hydrated(page);
  await page
    .getByRole("button", { name: say(testInfo, "לאפשר התראות", "Allow notifications") })
    .click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(
    page.getByText(say(testInfo, "ההתראות פועלות", "Notifications are on")).first(),
  ).toBeVisible();

  expect(await devicesOf(member.memberId)).toEqual([
    expect.objectContaining({ endpoint, label: "Android", deleted_at: null }),
  ]);
  // The test notification, sent right after (to the fake push service).
  await expect
    .poll(async () => (await notificationsOf(member.memberId, "test"))[0]?.sent_at ?? null)
    .not.toBeNull();
  // The step is done: it's off the checklist.
  await expect(
    page.getByRole("link", {
      name: say(testInfo, "להתקין ולהפעיל התראות", "Install and turn on notifications"),
    }),
  ).toHaveCount(0);
});

test("008 AC-1.5 a member who skipped it sees it on the setup checklist until it's done", async ({
  page,
  member,
}, testInfo) => {
  const step = () =>
    page.getByRole("link", {
      name: say(testInfo, "להתקין ולהפעיל התראות", "Install and turn on notifications"),
    });
  await openAsMember(page, member, "/");
  await expect(step()).toBeVisible();
  await step().click();
  await page.waitForURL("**/setup/notifications");

  await finishNotificationsStep(houseA, member.memberId);
  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(step()).toHaveCount(0);
});

test("008 AC-1.6 profile shows this device and sends a test", async ({
  page,
  context,
  member,
}, testInfo) => {
  test.skip(!isAndroid(testInfo), "Allowing notifications needs Chromium (the Android projects)");
  test.setTimeout(90_000);
  await fakeNotifications(context, "granted");
  await openAsMember(page, member, "/profile");
  await page
    .getByRole("link", { name: say(testInfo, "הגדרות התראות", "Notification settings") })
    .click();
  await page.waitForURL("**/profile/notifications");
  await hydrated(page);
  await expect(page.getByText(say(testInfo, "המכשיר הזה: כבוי", "This device: off"))).toBeVisible();
  await expect(
    page.getByText(
      say(testInfo, "אף מכשיר שלך לא מקבל התראות.", "None of your devices get notifications."),
    ),
  ).toBeVisible();

  await page
    .getByRole("button", { name: say(testInfo, "להפעיל במכשיר הזה", "Turn on for this device") })
    .click();
  await expect(page.getByText(say(testInfo, "המכשיר הזה: פועל", "This device: on"))).toBeVisible();
  await expect(
    page.getByText(
      say(testInfo, "מכשיר אחד שלך מקבל התראות.", "1 of your devices gets notifications."),
    ),
  ).toBeVisible();

  await page
    .getByRole("button", { name: say(testInfo, "לשלוח התראת ניסיון", "Send a test") })
    .click();
  await expect(
    page.getByText(say(testInfo, "התראת הניסיון נשלחה", "Test sent")).first(),
  ).toBeVisible();
  await expect.poll(async () => (await notificationsOf(member.memberId, "test")).length).toBe(2);

  await page
    .getByRole("button", { name: say(testInfo, "לכבות במכשיר הזה", "Turn off for this device") })
    .click();
  await expect(page.getByText(say(testInfo, "המכשיר הזה: כבוי", "This device: off"))).toBeVisible();
  expect((await devicesOf(member.memberId))[0]!.deleted_at).not.toBeNull();
});

test("008 AC-6.3 signing out turns off this device", async ({
  page,
  context,
  member,
}, testInfo) => {
  test.skip(!isAndroid(testInfo), "Allowing notifications needs Chromium (the Android projects)");
  await fakeNotifications(context, "granted");
  await openAsMember(page, member, "/profile/notifications");
  await hydrated(page);
  await page
    .getByRole("button", { name: say(testInfo, "להפעיל במכשיר הזה", "Turn on for this device") })
    .click();
  await expect(page.getByText(say(testInfo, "המכשיר הזה: פועל", "This device: on"))).toBeVisible();

  await page.goto("/");
  await signOutFromNavigation(page);
  await page.waitForURL("**/sign-in");
  expect((await devicesOf(member.memberId))[0]!.deleted_at).not.toBeNull();

  await openAsMember(page, member, "/profile/notifications");
  await expect(page.getByText(say(testInfo, "המכשיר הזה: כבוי", "This device: off"))).toBeVisible();
});

test("008 AC-1.4 blocked notifications say how to allow them", async ({
  page,
  context,
  member,
}, testInfo) => {
  test.skip(
    !isAndroid(testInfo),
    "Blocking notifications is checked in Chromium (the Android projects)",
  );
  await fakeNotifications(context, "denied", { blocked: true });
  const blocked = say(
    testInfo,
    "ההתראות חסומות במכשיר הזה",
    "Notifications are blocked on this device",
  );
  const allow = say(testInfo, "לאפשר התראות", "Allow notifications");

  await openAsMember(page, member, "/setup/notifications");
  await hydrated(page);
  await expect(page.getByText(blocked)).toBeVisible();
  await expect(page.getByRole("button", { name: allow })).toHaveCount(0);

  await page.goto("/profile/notifications");
  await hydrated(page);
  await expect(page.getByText(blocked)).toBeVisible();
});

test("008 AC-1.4 refusing when asked says how to allow it again", async ({
  page,
  context,
  member,
}, testInfo) => {
  test.skip(
    !isAndroid(testInfo),
    "Refusing notifications is checked in Chromium (the Android projects)",
  );
  await fakeNotifications(context, "denied");
  await openAsMember(page, member, "/setup/notifications");
  await hydrated(page);
  await page
    .getByRole("button", { name: say(testInfo, "לאפשר התראות", "Allow notifications") })
    .click();
  await expect(
    page.getByText(
      say(testInfo, "ההתראות חסומות במכשיר הזה", "Notifications are blocked on this device"),
    ),
  ).toBeVisible();
  expect(await devicesOf(member.memberId)).toEqual([]);
});

test("008 AC-1.2 iPhone in the browser shows how to add to the home screen, with no Allow button", async ({
  page,
  member,
}, testInfo) => {
  test.skip(
    !testInfo.project.name.startsWith("phone-ios"),
    "An iPhone's browser (the iPhone projects)",
  );
  const iphone = say(
    testInfo,
    "קודם מוסיפים את הומי למסך הבית",
    "Add Homi to the home screen first",
  );
  await openAsMember(page, member, "/setup/notifications");
  await hydrated(page);
  await expect(page.getByText(iphone)).toBeVisible();
  await expect(
    page.getByRole("button", { name: say(testInfo, "לאפשר התראות", "Allow notifications") }),
  ).toHaveCount(0);

  await page.goto("/profile/notifications");
  await hydrated(page);
  await expect(page.getByText(iphone)).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: say(testInfo, "להפעיל במכשיר הזה", "Turn on for this device"),
    }),
  ).toHaveCount(0);
});
