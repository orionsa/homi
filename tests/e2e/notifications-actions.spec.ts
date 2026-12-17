import type { TestInfo } from "@playwright/test";

import { SEED_HOUSES, SEED_MEMBERS } from "../../scripts/seed.ts";
import { addTaskTo, expect, test } from "./fixtures";
import { hydrated, isHebrew, openAsMember } from "./helpers";
import { addNotificationTo, giveTaskTo, taskStatusOf } from "./notifications-browser";

// Spec 008, T012: buttons on notifications, in the list and on the task
// they open (AC-2.7, AC-3.8, AC-3.9). The phone notification's own buttons
// need a real phone: docs/pre-production-checks.md.

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;
const adultA = SEED_MEMBERS.find((member) => member.displayName === "Adult A")!.id;

/** A text in the member's language (the project's). */
const say = (testInfo: TestInfo, he: string, en: string) =>
  isHebrew(testInfo.project.use.locale) ? he : en;

/** "Adult A asked you to take <title>", with Accept and Decline, about a new waiting task. */
async function askedAbout(memberId: string, title: string) {
  const taskId = await addTaskTo(houseA, {
    title,
    status: "waiting",
    assigneeId: memberId,
    assignedBy: adultA,
  });
  await addNotificationTo(houseA, memberId, {
    type: "task_asked",
    actorMemberId: adultA,
    params: { title },
    link: `/tasks/${taskId}`,
    subject: { type: "task", id: taskId },
    actions: ["accept", "decline"],
  });
  return taskId;
}

test("008 AC-2.7 a notification about a task someone else took has no buttons in the list", async ({
  page,
  member,
}, testInfo) => {
  const taken = await askedAbout(member.memberId, "Fix the gate");
  const mine = await askedAbout(member.memberId, "Water the plants");
  await giveTaskTo(taken, adultA);
  await openAsMember(page, member, "/notifications");
  await hydrated(page);

  const rows = page.getByRole("listitem");
  const takenRow = rows.filter({ hasText: "Fix the gate" });
  const mineRow = rows.filter({ hasText: "Water the plants" });
  // Taken by someone else: no buttons. Still waiting for the member: Accept and Decline.
  await expect(takenRow.getByTestId("notification-buttons")).toHaveCount(0);
  await expect(
    mineRow.getByRole("button", { name: say(testInfo, "אישור", "Accept") }),
  ).toBeVisible();
  await expect(
    mineRow.getByRole("button", { name: say(testInfo, "סירוב", "Decline") }),
  ).toBeVisible();

  // Accept from the list does what the app's Accept does (AC-3.8).
  await mineRow.getByRole("button", { name: say(testInfo, "אישור", "Accept") }).click();
  await expect(page.getByText(say(testInfo, "אושר:", "Accepted:")).first()).toBeVisible();
  await expect.poll(async () => (await taskStatusOf(mine)).status).toBe("accepted");
  await expect(mineRow.getByTestId("notification-buttons")).toHaveCount(0);
});

test("008 AC-3.9 opening a notification shows the same buttons on the task", async ({
  page,
  member,
}, testInfo) => {
  const taskId = await askedAbout(member.memberId, "Book the dentist");
  const accept = () => page.getByRole("button", { name: say(testInfo, "אישור", "Accept") });
  const details = () => page.locator("dl").first();

  // Opened as usual: the buttons come after the task's details.
  await openAsMember(page, member, `/tasks/${taskId}`);
  await expect(accept()).toBeVisible();
  expect((await accept().boundingBox())!.y).toBeGreaterThan((await details().boundingBox())!.y);

  // Opened from a notification: the same buttons, first.
  await page.goto(`/tasks/${taskId}?from=notification`);
  await expect(accept()).toBeVisible();
  expect((await accept().boundingBox())!.y).toBeLessThan((await details().boundingBox())!.y);
  await accept().click();
  await expect.poll(async () => (await taskStatusOf(taskId)).status).toBe("accepted");
});
