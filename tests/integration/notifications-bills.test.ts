import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { financeBillsWaitingJob } from "@/lib/jobs/financeBillsWaiting";
import { monthOf, todayIn } from "@/lib/months";
import { FakePushService } from "@/lib/push/fake";
import { zonedMoment } from "@/lib/zoned-time";
import { confirmBillPeriod, createBill, getBillPeriodState } from "@/modules/finance";
import { registerDevice, sendDue } from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T010: "Bill waiting", from the `finance-bills-waiting` job
// (AC-3.6; research R9, R11), taken back once paid (AC-5.6; R5).

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let anna: MoneyMember;
let ben: TestMember;

const ZONE = "Asia/Jerusalem";
const today = todayIn(ZONE);
const month = monthOf(today);

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** The job, as if run at `time` today on the house's clocks. */
const runAt = (time: string) =>
  withSystemTransaction(
    financeBillsWaitingJob(
      () => "local",
      () => zonedMoment(today, time, ZONE),
    ),
    fixtures.db,
  );

type Row = {
  id: string;
  member_id: string;
  actor_member_id: string | null;
  params: Record<string, unknown>;
  link: string;
  actions: string[];
  dedupe_key: string | null;
  withdrawn_at: Date | null;
};

async function waitingRows(billId: string): Promise<Row[]> {
  const { rows } = await sql<Row>`
    select id, member_id, actor_member_id, params, link, actions, dedupe_key, withdrawn_at
    from notifications.queue
    where type = 'bill_waiting' and subject_id = ${`${billId}:${month}`}
    order by member_id`.execute(fixtures.db);
  return rows;
}

let fixed: string;
let variable: string;
let older: string;

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.moneyHouse("Bill notices house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
  await fixtures.kidIn(anna.houseId, "Noam");
  const bill = (name: string, firstDueOn: string, isFixed: boolean) =>
    as(anna, (tx) =>
      createBill(tx, {
        name,
        amount: "420",
        categoryId: anna.categories.housing,
        frequency: "monthly",
        firstDueOn,
        isFixed,
      }),
    );
  fixed = await bill("Rent", today, true);
  variable = await bill("Electricity", today, false);
  // Waiting since an earlier day (as when notifications arrived): never told.
  const lastMonth = new Date(Date.parse(`${today}T12:00:00Z`) - 35 * 86_400_000);
  older = await bill("Water", todayIn(ZONE, lastMonth), true);
});

afterAll(() => fixtures.cleanUp());

describe("bills waiting", () => {
  it("008 AC-3.6 a bill whose payment date came notifies every adult once, from 09:00", async () => {
    // Before 09:00 at home: nothing yet.
    await runAt("08:30");
    expect(await waitingRows(fixed)).toEqual([]);

    await runAt("09:10");
    const rent = await waitingRows(fixed);
    expect(rent.map((row) => row.member_id).sort()).toEqual([anna.memberId, ben.memberId].sort());
    expect(rent[0]).toMatchObject({
      actor_member_id: null,
      params: { bill: "Rent", amountAgorot: 42000 },
      link: `/money/bills/${fixed}/${month}`,
      actions: ["paid"],
      dedupe_key: `bill:${fixed}:${month}`,
    });
    const electricity = await waitingRows(variable);
    expect(electricity).toHaveLength(2);
    expect(electricity[0]).toMatchObject({
      params: { bill: "Electricity", amountAgorot: null },
      actions: ["enter_amount"],
    });
    // Waiting since before today: nothing.
    const { rows: water } = await sql<{ n: number }>`
      select count(*)::int as n from notifications.queue
      where type = 'bill_waiting' and subject_id like ${`${older}:%`}`.execute(fixtures.db);
    expect(water[0]!.n).toBe(0);
    expect(await as(ben, (tx) => getBillPeriodState(tx, `${fixed}:${month}`))).toMatchObject({
      waiting: true,
      paid: false,
      isFixed: true,
    });
  });

  it("the job twice adds nothing", async () => {
    await runAt("10:25");
    await runAt("11:25");
    expect(await waitingRows(fixed)).toHaveLength(2);
    expect(await waitingRows(variable)).toHaveLength(2);
  });

  it("008 AC-5.6 a paid bill is not pushed after quiet hours", async () => {
    await as(ben, (tx) =>
      registerDevice(tx, {
        endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
        keys: {
          p256dh: `B${randomBytes(64).toString("base64url")}`,
          auth: randomBytes(16).toString("base64url"),
        },
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131.0 Mobile Safari/537.36",
      }),
    );
    // As if Ben's quiet hours held it back.
    const [benRent] = (await waitingRows(fixed)).filter((row) => row.member_id === ben.memberId);
    await sql`update notifications.queue set deliver_after = now() + interval '1 hour', sent_at = null
      where id = ${benRent!.id}`.execute(fixtures.db);

    await as(anna, (tx) => confirmBillPeriod(tx, fixed, month));
    expect((await waitingRows(fixed)).every((row) => row.withdrawn_at !== null)).toBe(true);

    // The quiet hours end: nothing about the paid bill is pushed.
    await sql`update notifications.queue set deliver_after = now() - interval '1 minute'
      where id = ${benRent!.id}`.execute(fixtures.db);
    const fake = new FakePushService();
    await sendDue(fixtures.db, { memberId: ben.memberId, push: fake.push });
    expect(fake.pushes.map((each) => each.payload.id)).not.toContain(benRent!.id);
    expect(await as(ben, (tx) => getBillPeriodState(tx, `${fixed}:${month}`))).toMatchObject({
      waiting: false,
      paid: true,
    });
  });
});
