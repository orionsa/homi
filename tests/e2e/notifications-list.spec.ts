import type { TestInfo } from "@playwright/test";

import { SEED_HOUSES } from "../../scripts/seed.ts";
import { addTaskTo, expect, test } from "./fixtures";
import { hydrated, isHebrew, openAsMember } from "./helpers";
import { addNotificationTo, deleteTask, readAtOf } from "./notifications-browser";

// Spec 008, T008: the notification list (AC-2.1, AC-2.4, AC-2.6, AC-2.7).
// Notifications are put straight in the database, as if made while the
// person's phone was off; the bell's place is checked in shell/navigation.spec.ts.

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;

/** A text in the member's language (the project's). */
const say = (testInfo: TestInfo, he: string, en: string) =>
  isHebrew(testInfo.project.use.locale) ? he : en;

/** "<someone> asked you to take <title>", about a task of House A. */
async function askedAbout(memberId: string, title: string) {
  const taskId = await addTaskTo(houseA, { title, status: "waiting", assigneeId: memberId });
  const id = await addNotificationTo(houseA, memberId, {
    type: "task_asked",
    params: { title },
    link: `/tasks/${taskId}`,
    subject: { type: "task", id: taskId },
  });
  return { id, taskId };
}

test("008 AC-2.1 a notification sent while the phone was off is in the list", async ({
  page,
  member,
}, testInfo) => {
  await addNotificationTo(houseA, member.memberId, {
    type: "test",
    link: "/profile/notifications",
  });
  await openAsMember(page, member, "/notifications");
  await expect(
    page.getByRole("heading", { name: say(testInfo, "התראות", "Notifications"), level: 1 }),
  ).toBeVisible();
  const row = page.getByTestId("notification-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(say(testInfo, "ההתראות פועלות", "Notifications are on"));
  await expect(row).toHaveAttribute("data-unread", "true");
  await expect(row).toContainText(/\d{2}\/\d{2}\/\d{4} · \d{2}:\d{2}/);
});

test("008 AC-2.4 tapping a row opens it and marks it read", async ({ page, member }, testInfo) => {
  const older = await askedAbout(member.memberId, "Water the plants");
  const newer = await askedAbout(member.memberId, "Take out the bins");
  await openAsMember(page, member, "/notifications");
  await hydrated(page);
  const bellCount = page.getByTestId("notification-count").first();
  await expect(bellCount).toHaveText("2");

  // Newest first.
  const rows = page.getByTestId("notification-row");
  await expect(rows.first()).toContainText("Take out the bins");
  await expect(rows.nth(1)).toContainText("Water the plants");

  await rows.first().click();
  await page.waitForURL((url) => url.pathname === `/tasks/${newer.taskId}`);
  // The address drops `n` once it's marked read, and the bell goes down.
  await expect(page).toHaveURL((url) => !url.searchParams.has("n"));
  await expect.poll(() => readAtOf(newer.id)).not.toBeNull();
  await expect(page.getByTestId("notification-count").first()).toHaveText("1");
  expect(await readAtOf(older.id)).toBeNull();

  // Back in the list: that one is read; "Mark all as read" reads the rest.
  await page.goto("/notifications");
  await hydrated(page);
  await expect(rows.first()).toHaveAttribute("data-unread", "false");
  await expect(rows.nth(1)).toHaveAttribute("data-unread", "true");
  await page
    .getByRole("button", { name: say(testInfo, "לסמן הכול כנקרא", "Mark all as read") })
    .click();
  await expect(rows.nth(1)).toHaveAttribute("data-unread", "false");
  await expect(page.getByTestId("notification-count")).toHaveCount(0);
  expect(await readAtOf(older.id)).not.toBeNull();
});

test("008 AC-2.6 opening a link from a phone notification marks it read", async ({
  page,
  member,
}) => {
  const { id, taskId } = await askedAbout(member.memberId, "Feed the cat");
  // The service worker opens the notification's link with `?n=<id>`.
  await openAsMember(page, member, `/tasks/${taskId}?n=${id}`);
  await hydrated(page);
  await expect.poll(() => readAtOf(id)).not.toBeNull();
  await expect(page).toHaveURL((url) => url.pathname === `/tasks/${taskId}` && url.search === "");
  await expect(page.getByTestId("notification-count")).toHaveCount(0);
});

test("008 AC-2.7 a notification about a deleted task still opens it as deleted", async ({
  page,
  member,
}, testInfo) => {
  const { taskId } = await askedAbout(member.memberId, "Fix the gate");
  await deleteTask(taskId);
  await openAsMember(page, member, "/notifications");
  const row = page.getByTestId("notification-row");
  await expect(row).toHaveCount(1);
  await row.click();
  await page.waitForURL((url) => url.pathname === `/tasks/${taskId}`);
  await expect(
    page.getByRole("heading", {
      name: say(testInfo, "המשימה הזאת נמחקה", "This task was deleted"),
      level: 1,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: say(testInfo, "משימות שנמחקו", "Deleted tasks") }),
  ).toBeVisible();
  // The row stays in the list.
  await page.goto("/notifications");
  await expect(row).toHaveCount(1);
});
