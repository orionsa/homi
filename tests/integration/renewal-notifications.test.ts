import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { createDocument } from "@/modules/documents";
import { enqueue } from "@/modules/notifications";
import { addDays, cancelTask, takeTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T015: "Renewal coming up" is taken back once it no longer applies
// (AC-9.4; spec 008, R5), the way tasks' own "asked" notifications are. Who
// gets it, and when, comes with T016.

const fixtures = new Fixtures();
let anna: TestMember;
let ben: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A document inside its renewal window: saving it makes its renewal task (T005). */
async function renewalTask(name: string): Promise<string> {
  const id = await as(anna, (tx) =>
    createDocument(tx, {
      name,
      type: "insurance",
      expiresOn: addDays(todayIn("Asia/Jerusalem"), 20),
    }),
  );
  const { rows } = await sql<{ renewal_task_id: string }>`
    select renewal_task_id from documents.documents where id = ${id}`.execute(fixtures.db);
  return rows[0]!.renewal_task_id;
}

/** Sends "Renewal coming up" about a task to both adults, as the job does. */
function notifyBoth(taskId: string, name: string) {
  return withSystemTransaction(
    (tx) =>
      enqueue(tx, {
        houseId: anna.houseId,
        recipients: [anna.memberId, ben.memberId],
        type: "renewal_coming_up",
        subject: { type: "task", id: taskId },
        params: { name, kind: "renew", expiresOn: "2030-01-01", owner: null },
        link: `/tasks/${taskId}`,
        actions: ["take", "snooze_day", "snooze_week"],
        dedupeKey: `renewal:${taskId}:coming-up`,
      }),
    fixtures.db,
  );
}

async function waiting(taskId: string): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    select count(*)::int as count from notifications.queue
    where type = 'renewal_coming_up' and subject_id = ${taskId} and withdrawn_at is null`.execute(
    fixtures.db,
  );
  return rows[0]!.count;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Renewal notices house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
});

afterAll(() => fixtures.cleanUp());

describe("renewal notifications (AC-9.4)", () => {
  it("010 AC-9.4 taking or cancelling a renewal task withdraws its unsent renewal notifications", async () => {
    const taken = await renewalTask("Car insurance");
    expect(await notifyBoth(taken, "Car insurance")).toBe(2);
    expect(await waiting(taken)).toBe(2);
    await as(ben, (tx) => takeTask(tx, taken));
    expect(await waiting(taken)).toBe(0);

    const cancelled = await renewalTask("Home insurance");
    expect(await notifyBoth(cancelled, "Home insurance")).toBe(2);
    await as(anna, (tx) => cancelTask(tx, cancelled, { seenStatus: "open" }));
    expect(await waiting(cancelled)).toBe(0);
  });
});
