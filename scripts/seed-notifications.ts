/**
 * Example notifications for Test House A (spec 008, T017), so the list, the
 * bell and the buttons can be tried on a preview without setting anything
 * up. All names are made up. Runs after `seedTasks`, in the same
 * transaction.
 *
 * - Admin A and Adult A each get one notification of every type, some read
 *   and some not, spread over the last few days. They are about the seed's
 *   own tasks, events, Supermarket list and electricity bill.
 * - They are marked sent already, so nothing seeded reaches a phone.
 * - Adult A has quiet hours every day from 22:00 to 07:00.
 * - The seeded tasks and events have their reminders (seedTasks); those
 *   over the coming week are sent by the reminders job when their time comes.
 *
 * Test House B gets nothing, for the isolation tests.
 *
 * Every row has a fixed id, so running the seed again puts each seeded
 * notification back as described here (read or unread as documented; the
 * step that puts their times in the past has the triggers off, so it has no
 * audit-log rows). What
 * the testers changed in their own settings stays, apart from the seeded
 * quiet period, which is put back.
 */
import { createHash } from "node:crypto";

import type postgres from "postgres";

import { monthOf, todayIn } from "../src/lib/months.ts";
import { seedMoneyId } from "./seed-money.ts";
import { seedTasksId } from "./seed-tasks.ts";

export type SeedNotificationsMembers = { adminId: string; adultId: string };

/** A fixed id per house and name, so running the seed again updates the same rows. */
export function seedNotificationsId(houseId: string, name: string): string {
  const hex = createHash("md5").update(`${houseId}:notifications:${name}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** Every type a person can get, each seeded once per adult. */
export const SEEDED_TYPES = [
  "task_asked",
  "task_answered",
  "task_reminder",
  "task_unassigned_soon",
  "task_comment",
  "event_reminder",
  "going_shopping",
  "bill_waiting",
  "test",
  "summary",
] as const;

type Seeded = {
  type: (typeof SEEDED_TYPES)[number];
  subject: { type: "task" | "event" | "trip" | "bill_period"; id: string } | null;
  params: Record<string, unknown>;
  link: string;
  actions: string[];
  /** From the other adult; null for the house's own (jobs, tests). */
  fromOther: boolean;
  hoursAgo: number;
  read: boolean;
};

export async function seedNotifications(
  tx: postgres.TransactionSql,
  houseId: string,
  members: SeedNotificationsMembers,
  today: string = todayIn("Asia/Jerusalem"),
): Promise<void> {
  const task = (key: string) => seedTasksId(houseId, key);
  const [main] = await tx<{ id: string }[]>`
    select id from shopping.lists where house_id = ${houseId} and is_main and deleted_at is null`;
  const [trip] = await tx<{ id: string }[]>`
    select id from shopping.trips
    where list_id = ${main!.id} and finished_at is null and deleted_at is null
    order by created_at desc limit 1`;
  const electricity = seedMoneyId(houseId, "bill-electricity");
  const month = monthOf(today);

  const forEach: Seeded[] = [
    {
      type: "task_asked",
      subject: { type: "task", id: task("todo-car") },
      params: { title: "Book the car service" },
      link: `/tasks/${task("todo-car")}`,
      actions: ["accept", "decline"],
      fromOther: true,
      hoursAgo: 2,
      read: false,
    },
    {
      type: "task_answered",
      subject: { type: "task", id: task("todo-tap") },
      params: { title: "Fix the kitchen tap", answer: "accepted" },
      link: `/tasks/${task("todo-tap")}`,
      actions: [],
      fromOther: true,
      hoursAgo: 30,
      read: true,
    },
    {
      type: "task_reminder",
      subject: { type: "task", id: task("todo-water") },
      params: { title: "Pay the water bill", on: today },
      link: `/tasks/${task("todo-water")}`,
      actions: ["done"],
      fromOther: false,
      hoursAgo: 5,
      read: false,
    },
    {
      type: "task_unassigned_soon",
      subject: { type: "task", id: task("todo-gate") },
      params: { title: "Fix the gate", on: today },
      link: `/tasks/${task("todo-gate")}`,
      actions: ["take"],
      fromOther: false,
      hoursAgo: 8,
      read: false,
    },
    {
      type: "task_comment",
      subject: { type: "task", id: task("todo-gate") },
      params: { title: "Fix the gate", comment: "I'll pick up a new hinge." },
      link: `/tasks/${task("todo-gate")}`,
      actions: [],
      fromOther: true,
      hoursAgo: 26,
      read: true,
    },
    {
      type: "event_reminder",
      subject: { type: "event", id: task("event-trip") },
      params: { title: "School trip", on: today },
      link: `/events/${task("event-trip")}`,
      actions: [],
      fromOther: false,
      hoursAgo: 50,
      read: true,
    },
    {
      type: "going_shopping",
      subject: trip ? { type: "trip", id: trip.id } : null,
      params: { list: null, main: true, madeOn: today },
      link: `/shopping/lists/${main!.id}`,
      actions: ["open_list"],
      fromOther: true,
      hoursAgo: 1,
      read: false,
    },
    {
      type: "bill_waiting",
      subject: { type: "bill_period", id: `${electricity}:${month}` },
      params: { bill: "Electricity", amountAgorot: null },
      link: `/money/bills/${electricity}/${month}`,
      actions: ["enter_amount"],
      fromOther: false,
      hoursAgo: 75,
      read: false,
    },
    {
      type: "test",
      subject: null,
      params: {},
      link: "/profile/notifications",
      actions: [],
      fromOther: false,
      hoursAgo: 100,
      read: true,
    },
    {
      type: "summary",
      subject: null,
      params: { count: 4 },
      link: "/notifications",
      actions: [],
      fromOther: false,
      hoursAgo: 120,
      read: true,
    },
  ];

  const people = [
    { key: "admin", memberId: members.adminId, other: members.adultId },
    { key: "adult", memberId: members.adultId, other: members.adminId },
  ];
  for (const person of people) {
    for (const seeded of forEach) {
      const row = {
        id: seedNotificationsId(houseId, `${person.key}-${seeded.type}`),
        house_id: houseId,
        member_id: person.memberId,
        type: seeded.type,
        actor_member_id: seeded.fromOther ? person.other : null,
        subject_type: seeded.subject?.type ?? null,
        subject_id: seeded.subject?.id ?? null,
        params: tx.json(seeded.params as postgres.JSONValue),
        link: seeded.link,
        actions: seeded.actions,
        dedupe_key: null,
        deliver_after: null,
        claimed_until: null,
        withdrawn_at: null,
      };
      const columns = Object.keys(row).filter((column) => column !== "id");
      const at = tx`now() - ${`${seeded.hoursAgo} hours`}::interval`;
      // Already sent, so the sender leaves them alone.
      await tx`
        insert into notifications.queue ${tx(row as unknown as Record<string, never>)}
        on conflict (id) do update set ${tx(row as unknown as Record<string, never>, ...columns)},
          deleted_at = null, deleted_by = null`;
      // Their times in the past: the audit trigger keeps created_at, so it's
      // off for this one step, as the money and shopping seeds do.
      await tx`set local session_replication_role = replica`;
      await tx`
        update notifications.queue
        set created_at = ${at}, sent_at = ${at},
            read_at = ${seeded.read ? at : null}
        where id = ${row.id}`;
      await tx`set local session_replication_role = origin`;
    }
  }

  // Adult A's quiet hours: every day, 22:00 to 07:00.
  const quiet = {
    id: seedNotificationsId(houseId, "adult-quiet"),
    house_id: houseId,
    member_id: members.adultId,
    start_day: null,
    end_day: null,
    start_time: "22:00",
    end_time: "07:00",
  };
  await tx`
    insert into notifications.quiet_hours ${tx(quiet as unknown as Record<string, never>)}
    on conflict (id) do update set start_day = null, end_day = null,
      start_time = excluded.start_time, end_time = excluded.end_time,
      deleted_at = null, deleted_by = null`;
}
