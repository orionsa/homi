import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { documentsRenewalsJob } from "@/lib/jobs/documentsRenewals";
import { todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import { createDocument, createDueRenewals } from "@/modules/documents";
import { addDays, alertUnassignedSoon, updateTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T016: the `documents-renewals` job and "Renewal coming up"
// (research R4, R5; AC-4.1, AC-4.3, AC-4.4, AC-9.1, AC-9.8, AC-8.6). The job
// is run with a fixed clock on today's date in Israel. Documents for the job
// are written straight into the table, as if saved before their window, so
// saving them doesn't already make their task.

const fixtures = new Fixtures();
let dana: TestMember;
let yoni: TestMember;
const ZONE = "Asia/Jerusalem";

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);
const system = <T>(step: Parameters<typeof withSystemTransaction<T>>[0]) =>
  withSystemTransaction(step, fixtures.db);

const today = () => todayIn(ZONE);
/** Today at this time in Israel, the houses' time zone here. */
const at = (time: `${number}:${number}`, day = today()) => zonedMoment(day, time, ZONE);

/** A document as if saved earlier, before its window: no renewal task yet. */
async function waitingDocument(
  expiresOn: string,
  extra: { type?: string; leadDays?: number; carLabel?: string } = {},
): Promise<string> {
  const id = randomUUID();
  await sql`
    insert into documents.documents (id, house_id, name, type, expires_on, lead_days, car_label)
    values (${id}, ${dana.houseId}, ${`Doc ${id.slice(0, 6)}`}, ${extra.type ?? "insurance"},
            ${expiresOn}, ${extra.leadDays ?? 30}, ${extra.carLabel ?? null})`.execute(fixtures.db);
  return id;
}

type TaskRow = {
  id: string;
  status: string;
  assignee_id: string | null;
  due_on: string;
  title: string;
  reminder: string;
  created_by: string | null;
};

async function tasksOf(documentId: string): Promise<TaskRow[]> {
  const { rows } = await sql<TaskRow>`
    select id, status, assignee_id, due_on::text as due_on, title, reminder, created_by
    from tasks.tasks where renewal_document_id = ${documentId} order by created_at`.execute(
    fixtures.db,
  );
  return rows;
}

type NoticeRow = {
  member_id: string;
  type: string;
  actor_member_id: string | null;
  params: Record<string, unknown>;
  link: string;
  actions: string[];
  dedupe_key: string | null;
  withdrawn_at: Date | null;
};

async function noticesAbout(taskId: string, type = "renewal_coming_up"): Promise<NoticeRow[]> {
  const { rows } = await sql<NoticeRow>`
    select member_id, type, actor_member_id, params, link, actions, dedupe_key, withdrawn_at
    from notifications.queue where subject_id = ${taskId} and type = ${type}
    order by member_id`.execute(fixtures.db);
  return rows;
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.houseWithMember("Renewals job house");
  yoni = await fixtures.memberWithLogin(dana.houseId, "adult", "Yoni");
});

afterAll(() => fixtures.cleanUp());

describe("the documents-renewals job (research R4)", () => {
  it("010 AC-4.1 on the window's first day, from 09:00 house time, the job creates one open-pool to-do due on the expiry date, titled by type, created by Homi", async () => {
    const expiresOn = addDays(today(), 30);
    const id = await waitingDocument(expiresOn, { type: "car_test", carLabel: "Mazda 3" });

    await system((tx) => createDueRenewals(tx, at("08:59")));
    expect(await tasksOf(id)).toEqual([]);

    await system((tx) => createDueRenewals(tx, at("09:00")));
    const tasks = await tasksOf(id);
    expect(tasks).toEqual([
      expect.objectContaining({
        status: "open",
        assignee_id: null,
        due_on: expiresOn,
        created_by: null,
      }),
    ]);
    expect(tasks[0]!.title).toMatch(/^Doc /);
    const { rows } = await sql<{ renewal_task_id: string; renewal_for: string }>`
      select renewal_task_id, renewal_for::text as renewal_for
      from documents.documents where id = ${id}`.execute(fixtures.db);
    expect(rows[0]).toEqual({ renewal_task_id: tasks[0]!.id, renewal_for: expiresOn });
  });

  it("010 AC-4.3 running the job twice, or after missed days, gives each document one renewal task", async () => {
    // Its window started 5 days ago: the job missed those days.
    const late = await waitingDocument(addDays(today(), 25));
    // And one already past its expiry date.
    const expired = await waitingDocument(addDays(today(), -2));
    await system((tx) => createDueRenewals(tx, at("10:35")));
    await system((tx) => createDueRenewals(tx, at("11:35")));
    await system((tx) => createDueRenewals(tx, at("11:35")));
    expect(await tasksOf(late)).toHaveLength(1);
    expect(await tasksOf(expired)).toHaveLength(1);
    // Before its window, nothing.
    const later = await waitingDocument(addDays(today(), 31));
    await system((tx) => createDueRenewals(tx, at("12:35")));
    expect(await tasksOf(later)).toEqual([]);
  });

  it("010 AC-4.4 a renewal task gets the house's default reminder and the 2-day open-pool alert, and its first appearance notifies every adult", async () => {
    const id = await waitingDocument(addDays(today(), 1));
    await system((tx) => createDueRenewals(tx, at("09:35")));
    const [task] = await tasksOf(id);
    // The house's default: with none set, "1 day before" (spec 008, AC-4.5).
    expect(task!.reminder).toBe("day_before");

    expect((await noticesAbout(task!.id)).map((row) => row.member_id).sort()).toEqual(
      [dana.memberId, yoni.memberId].sort(),
    );
    // Due tomorrow with nobody on it: "Nobody has taken" to every adult as well.
    await system((tx) => alertUnassignedSoon(tx, at("09:40")));
    expect(await noticesAbout(task!.id, "task_unassigned_soon")).toHaveLength(2);
  });
});

describe("Renewal coming up (research R5)", () => {
  it("010 AC-9.1 every adult but the one who saved gets Renewal coming up with its three buttons; from the job, every adult", async () => {
    // Saved by Dana inside its window: the task comes at once, and Yoni hears of it.
    const expiresOn = addDays(today(), 20);
    const saved = await as(dana, (tx) =>
      createDocument(tx, {
        name: "Car insurance",
        type: "insurance",
        expiresOn,
        carLabel: "Mazda 3",
      }),
    );
    const [task] = await tasksOf(saved);
    expect(await noticesAbout(task!.id)).toEqual([
      {
        member_id: yoni.memberId,
        type: "renewal_coming_up",
        actor_member_id: dana.memberId,
        params: { name: "Car insurance", kind: "renew", expiresOn, owner: "Mazda 3" },
        link: `/tasks/${task!.id}`,
        actions: ["take", "snooze_day", "snooze_week"],
        dedupe_key: `renewal:${task!.id}:coming-up`,
        withdrawn_at: null,
      },
    ]);

    // From the job: everyone, with no one as its cause.
    const fromJob = await waitingDocument(addDays(today(), 10));
    await system((tx) => createDueRenewals(tx, at("09:35")));
    const [jobTask] = await tasksOf(fromJob);
    const notices = await noticesAbout(jobTask!.id);
    expect(notices.map((row) => row.member_id).sort()).toEqual(
      [dana.memberId, yoni.memberId].sort(),
    );
    expect(notices.every((row) => row.actor_member_id === null)).toBe(true);
  });

  it("010 AC-9.5 a renewal 5 days away offers Remind me tomorrow but not in a week", async () => {
    const id = await waitingDocument(addDays(today(), 5));
    await system((tx) => createDueRenewals(tx, at("09:35")));
    const [task] = await tasksOf(id);
    for (const notice of await noticesAbout(task!.id)) {
      expect(notice.actions).toEqual(["take", "snooze_day"]);
    }
  });

  it("010 AC-9.8 a renewal task created already assigned sends only the assignment notification", async () => {
    // Saved, then given to Yoni at once in the same change: only "asked" stays.
    const expiresOn = addDays(today(), 15);
    const taskId = await as(dana, async (tx) => {
      const document = await createDocument(tx, {
        name: "Home insurance",
        type: "insurance",
        expiresOn,
      });
      const { rows } = await sql<{ renewal_task_id: string }>`
        select renewal_task_id from documents.documents where id = ${document}`.execute(tx);
      const id = rows[0]!.renewal_task_id;
      const { rows: task } = await sql<{ status: string }>`
        select status from tasks.tasks where id = ${id}`.execute(tx);
      await updateTask(tx, id, { assigneeId: yoni.memberId, seenStatus: task[0]!.status });
      return id;
    });
    const waiting = (await noticesAbout(taskId)).filter((row) => row.withdrawn_at === null);
    expect(waiting).toEqual([]);
    expect(await noticesAbout(taskId, "task_asked")).toEqual([
      expect.objectContaining({ member_id: yoni.memberId, withdrawn_at: null }),
    ]);
  });

  it("010 AC-8.6 with documents off in production the job does nothing", async () => {
    const id = await waitingDocument(addDays(today(), 12));
    const { rows } = await sql<{ on: boolean }>`
      select enabled_in_production as on from platform.release_switches where feature = 'documents'`.execute(
      fixtures.db,
    );
    expect(rows[0]!.on).toBe(false);
    const job = documentsRenewalsJob(
      () => "production",
      () => at("09:35"),
    );
    await system((tx) => job(tx));
    expect(await tasksOf(id)).toEqual([]);
    // Elsewhere it runs.
    await system((tx) =>
      documentsRenewalsJob(
        () => "local",
        () => at("09:35"),
      )(tx),
    );
    expect(await tasksOf(id)).toHaveLength(1);
  });
});
