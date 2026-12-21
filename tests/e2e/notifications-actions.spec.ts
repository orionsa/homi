import type { TestInfo } from "@playwright/test";

import { SEED_HOUSES, SEED_MEMBERS } from "../../scripts/seed.ts";
import postgres from "postgres";

import { addDocumentTo, addTaskTo, expect, houseOfTwo, test } from "./fixtures";
import { hydrated, isHebrew, openAsMember, signInTo } from "./helpers";
import {
  addNotificationTo,
  giveTaskTo,
  runJob,
  setHouseTimeZone,
  taskStatusOf,
} from "./notifications-browser";

// Spec 008, T012: buttons on notifications, in the list and on the task
// they open (AC-2.7, AC-3.8, AC-3.9). The phone notification's own buttons
// need a real phone: docs/pre-production-checks.md.

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;
const adultA = SEED_MEMBERS.find((member) => member.displayName === "Adult A")!.id;

/** A text in the member's language (the project's). */
const say = <T extends string | RegExp>(testInfo: TestInfo, he: T, en: T) =>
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

// Spec 010, T018: "Renewal coming up" and its buttons in the list (AC-9.2,
// AC-9.3, AC-9.7). The `documents-renewals` job makes the renewal tasks and
// sends the snoozes; it works from 09:00 house time, so each house gets a
// time zone where it's daytime now.

/** A time zone where it's now between 09:00 and 21:59, so the job acts there. */
function daytimeZone(): string {
  const zones = [
    "Asia/Jerusalem",
    "America/New_York",
    "America/Los_Angeles",
    "Pacific/Honolulu",
    "Pacific/Pago_Pago",
    "Pacific/Kiritimati",
    "Asia/Tokyo",
    "Asia/Kolkata",
    "Europe/London",
  ];
  const hour = (zone: string) =>
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date()),
    );
  return zones.find((zone) => hour(zone) >= 9 && hour(zone) <= 21)!;
}

/** A day `count` days from today in that zone, as YYYY-MM-DD. */
const dayIn = (zone: string, count: number) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());
  const day = new Date(`${today}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
};

async function inDatabase<T>(step: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await step(sql);
  } finally {
    await sql.end();
  }
}

/** The renewal task the job made for a document. */
const renewalTaskOf = (documentId: string) =>
  inDatabase(async (sql) => {
    const [row] = await sql<{ renewal_task_id: string }[]>`
      select renewal_task_id from documents.documents where id = ${documentId}`;
    return row!.renewal_task_id;
  });

/** A house of two whose document's renewal window has started, after the job ran: both are told. */
async function renewalHouse(
  name: string,
  people: {
    newcomer: Parameters<typeof houseOfTwo>[1];
    outsider: Parameters<typeof houseOfTwo>[2];
  },
  testInfo: TestInfo,
  baseURL: string,
  documents: { name: string; expiresIn: number }[],
) {
  const language = isHebrew(testInfo.project.use.locale) ? "he" : "en";
  const house = await houseOfTwo(name, people.newcomer, people.outsider, language);
  const zone = daytimeZone();
  await setHouseTimeZone(house.houseId, zone);
  const ids: string[] = [];
  for (const document of documents) {
    ids.push(
      await addDocumentTo(house.houseId, {
        name: document.name,
        type: "insurance",
        expiresOn: dayIn(zone, document.expiresIn),
      }),
    );
  }
  await runJob(baseURL, "documents-renewals");
  return { house, tasks: await Promise.all(ids.map(renewalTaskOf)) };
}

const rowAbout = (page: import("@playwright/test").Page, name: string) =>
  page.getByTestId("notification-row").filter({ hasText: name });
/** The list's items about a document (its row and, under it, its buttons). */
const itemsAbout = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("listitem").filter({ has: rowAbout(page, name) });
const buttonsAfter = (page: import("@playwright/test").Page, name: string) =>
  itemsAbout(page, name).first().getByTestId("notification-buttons");
const toasts = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: /התראות|Notifications/ });

test("010 AC-9.2 I'll take it on a renewal notification takes the task, or says who has it", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const { house, tasks } = await renewalHouse(
    "Renewal take house",
    { newcomer, outsider },
    testInfo,
    baseURL!,
    [
      { name: "Car insurance", expiresIn: 20 },
      { name: "Home insurance", expiresIn: 25 },
    ],
  );
  await signInTo(page, newcomer, "/notifications");
  await hydrated(page);
  const take = say(testInfo, "אני לוקח/ת", "I'll take it");

  // Takes it, as in the app.
  await buttonsAfter(page, "Car insurance").getByRole("button", { name: take }).click();
  await expect(
    toasts(page).getByText(say(testInfo, "המשימה שלך:", "It's yours:"), { exact: false }),
  ).toBeVisible();
  await expect
    .poll(() => taskStatusOf(tasks[0]!))
    .toEqual({ status: "accepted", assignee_id: house.adminId });

  // The list has refreshed: the taken renewal has no buttons any more. (Wait
  // for it, or the refresh replaces the next button while it's being pressed.)
  await expect(buttonsAfter(page, "Car insurance")).toHaveCount(0);
  await expect(
    buttonsAfter(page, "Home insurance").getByRole("button", { name: take }),
  ).toBeVisible();

  // Someone else took the other one first: nothing changes, and Homi says who.
  await giveTaskTo(tasks[1]!, house.adultId);
  await buttonsAfter(page, "Home insurance").getByRole("button", { name: take }).click();
  await expect(
    // The name is isolated (direction marks around it).
    toasts(page).getByText(
      say(
        testInfo,
        new RegExp(`המשימה אצל \\W?${house.adultName}`),
        new RegExp(`${house.adultName}\\W? has it`),
      ),
    ),
  ).toBeVisible();
});

test("010 AC-9.3 Remind me tomorrow from the list says when it will come back; 010 AC-9.7 a snoozed renewal comes back new and unread, with its buttons", async ({
  page,
  newcomer,
  outsider,
  baseURL,
}, testInfo) => {
  const { tasks } = await renewalHouse(
    "Renewal snooze house",
    { newcomer, outsider },
    testInfo,
    baseURL!,
    [{ name: "Car insurance", expiresIn: 20 }],
  );
  await signInTo(page, outsider, "/notifications");
  await hydrated(page);
  await expect(rowAbout(page, "Car insurance")).toHaveCount(1);
  const buttons = buttonsAfter(page, "Car insurance");
  await expect(buttons.getByRole("button")).toHaveText([
    say(testInfo, "אני לוקח/ת", "I'll take it"),
    say(testInfo, "להזכיר לי מחר", "Remind me tomorrow"),
    say(testInfo, "להזכיר לי בעוד שבוע", "Remind me in a week"),
  ]);
  await buttons
    .getByRole("button", { name: say(testInfo, "להזכיר לי מחר", "Remind me tomorrow") })
    .click();
  await expect(
    toasts(page).getByText(say(testInfo, "נזכיר לך מחר", "We'll remind you tomorrow"), {
      exact: false,
    }),
  ).toBeVisible();

  // A day later (its time moved to a moment ago), the job brings it back.
  await inDatabase(
    (sql) => sql`update documents.renewal_snoozes set remind_at = now() - interval '1 minute'
                 where task_id = ${tasks[0]!} and sent_at is null and deleted_at is null`,
  );
  await runJob(baseURL!, "documents-renewals");
  await page.reload();
  await hydrated(page);
  const rows = rowAbout(page, "Car insurance");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute("data-unread", "true");
  await expect(rows.nth(1)).toHaveAttribute("data-unread", "false");
  await expect(
    buttonsAfter(page, "Car insurance")
      .first()
      .getByRole("button", {
        name: say(testInfo, "אני לוקח/ת", "I'll take it"),
      }),
  ).toBeVisible();
});
