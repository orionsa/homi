/**
 * Example tasks and events for Test House A (spec 007, research R12), so
 * every quickstart scenario can be run on a preview without setting anything
 * up. All names are made up. Runs after `seedMoney`, in the same
 * transaction.
 *
 * - To-dos in every status: two open, one waiting for Adult A (asked by
 *   Admin A), one accepted by Admin A, two done and one cancelled. One of
 *   the done ones, "Fix the kitchen tap", is the money seed's "Plumber"
 *   expense of this month (source `task`), so money's totals don't change.
 * - Four appointments over the next two weeks: accepted, waiting and open.
 * - Three events: a time slot, an all-day one and one over three days with
 *   both adults and a guest.
 * - "Take out the trash", every Sunday and Wednesday from today, taking
 *   turns between Admin A and Adult A, with its occurrences for the next 60
 *   days (the daily job makes later ones). Admin A accepted the series, so
 *   their turns are accepted and Adult A's wait for them.
 * - A comment by Adult A on "Fix the gate".
 *
 * Test House B gets nothing, for the isolation tests.
 *
 * Every row has a fixed id, so running the seed again puts each seeded
 * to-do, appointment, event and comment back as described here (undeleted,
 * in its documented status). The trash is made once: a later run only adds
 * the new dates the series still has. What the testers added by hand stays.
 */
import { createHash } from "node:crypto";

import type postgres from "postgres";

import { todayIn } from "../src/lib/months.ts";
import { seedMoneyId } from "./seed-money.ts";

export type SeedTasksMembers = { adminId: string; adultId: string; kidId: string };

/** A fixed id per house and name, so running the seed again updates the same rows. */
export function seedTasksId(houseId: string, name: string): string {
  const hex = createHash("md5").update(`${houseId}:tasks:${name}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/** A day `days` after `day` (both "YYYY-MM-DD"). */
function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

type Row = Record<string, string | number | boolean | Date | string[] | number[] | null>;

/** How far ahead the trash's occurrences are made, as the daily job does. */
const AHEAD_DAYS = 60;

export async function seedTasks(
  tx: postgres.TransactionSql,
  houseId: string,
  members: SeedTasksMembers,
  today: string = todayIn("Asia/Jerusalem"),
): Promise<void> {
  const id = (name: string) => seedTasksId(houseId, name);
  const { adminId, adultId, kidId } = members;
  // A time on the house's clocks (Israel), summer or winter, as an instant.
  const at = async (day: string, time: string): Promise<Date> => {
    const [row] = await tx<{ at: Date }[]>`
      select (${`${day} ${time}`}::timestamp at time zone 'Asia/Jerusalem') as at`;
    return row!.at;
  };
  const [now] = await tx<{ at: Date }[]>`select now() as at`;
  /** The tasks and events this run wrote, for their reminder times. */
  const written = { tasks: [] as string[], events: [] as string[] };
  /** Puts a seeded row back as documented: inserted the first time, reset after. */
  const put = async (table: string, row: Row) => {
    if (table === "tasks.tasks") written.tasks.push(String(row.id));
    if (table === "tasks.events") written.events.push(String(row.id));
    const columns = Object.keys(row).filter((column) => column !== "id");
    await tx`
      insert into ${tx(table)} ${tx(row as Record<string, never>)}
      on conflict (id) do update set ${tx(row as Record<string, never>, ...columns)}, deleted_at = null, deleted_by = null`;
  };
  const task = (key: string, values: Row) =>
    put("tasks.tasks", {
      id: id(key),
      house_id: houseId,
      type: "todo",
      description: null,
      location: null,
      due_on: null,
      starts_at: null,
      ends_at: null,
      status: "open",
      assignee_id: null,
      assigned_by: null,
      declined_by: null,
      decline_reason: null,
      status_before_done: null,
      done_at: null,
      done_by: null,
      cancelled_at: null,
      cancelled_by: null,
      event_id: null,
      series_id: null,
      occurs_on: null,
      occurrence_number: null,
      detached: false,
      created_by: adminId,
      ...values,
    });

  // 1. To-dos in every status.
  await task("todo-gate", { title: "Fix the gate", due_on: addDays(today, 3) });
  await task("todo-bulbs", { title: "Buy light bulbs", created_by: adultId });
  await task("todo-car", {
    title: "Book the car service",
    due_on: addDays(today, 5),
    status: "waiting",
    assignee_id: adultId,
    assigned_by: adminId,
  });
  await task("todo-water", {
    title: "Pay the water bill",
    due_on: addDays(today, 1),
    status: "accepted",
    assignee_id: adminId,
    assigned_by: adminId,
  });
  await task("todo-tap", {
    title: "Fix the kitchen tap",
    status: "done",
    assignee_id: adultId,
    assigned_by: adultId,
    status_before_done: "accepted",
    done_at: now!.at,
    done_by: adultId,
    created_by: adultId,
  });
  await task("todo-books", {
    title: "Return the library books",
    status: "done",
    status_before_done: "open",
    done_at: now!.at,
    done_by: adminId,
  });
  await task("todo-sofa", {
    title: "Order a new sofa",
    status: "cancelled",
    cancelled_at: now!.at,
    cancelled_by: adminId,
  });
  // The plumber the money seed paid this month came from the tap.
  await tx`
    update finance.expenses set source = 'task', source_id = ${id("todo-tap")}
    where id = ${seedMoneyId(houseId, "expense-t-plumber")}`;
  await put("tasks.comments", {
    id: id("comment-gate"),
    house_id: houseId,
    task_id: id("todo-gate"),
    author_id: adultId,
    body: "I'll pick up a new hinge.",
    edited_at: null,
    created_by: adultId,
  });

  // 2. Appointments over the next two weeks.
  const appointments: {
    key: string;
    title: string;
    day: number;
    from: string;
    to: string | null;
    location: string;
    values: Row;
  }[] = [
    {
      key: "appt-dentist",
      title: "Dentist check-up",
      day: 2,
      from: "16:00",
      to: "16:45",
      location: "Smile Clinic",
      values: { status: "accepted", assignee_id: adminId, assigned_by: adminId },
    },
    {
      key: "appt-teacher",
      title: "Parent-teacher meeting",
      day: 6,
      from: "18:30",
      to: "19:30",
      location: "School",
      values: { status: "accepted", assignee_id: adultId, assigned_by: adultId },
    },
    {
      key: "appt-garage",
      title: "Car at the garage",
      day: 9,
      from: "08:00",
      to: null,
      location: "Main Street Garage",
      values: {},
    },
    {
      key: "appt-vet",
      title: "Vet visit",
      day: 12,
      from: "17:00",
      to: "17:30",
      location: "Paws Vet",
      values: { status: "waiting", assignee_id: adultId, assigned_by: adminId },
    },
  ];
  for (const appointment of appointments) {
    const day = addDays(today, appointment.day);
    await task(appointment.key, {
      type: "appointment",
      title: appointment.title,
      location: appointment.location,
      starts_at: await at(day, appointment.from),
      ends_at: appointment.to ? await at(day, appointment.to) : null,
      ...appointment.values,
    });
  }
  await put("tasks.task_for_whom", {
    id: id("for-dentist"),
    house_id: houseId,
    task_id: id("appt-dentist"),
    member_id: kidId,
  });

  // 3. Events: a time slot, an all-day one and three days with a guest.
  const event = (key: string, values: Row) =>
    put("tasks.events", {
      id: id(key),
      house_id: houseId,
      starts_at: null,
      ends_at: null,
      start_on: null,
      end_on: null,
      location: null,
      note: null,
      created_by: adminId,
      ...values,
    });
  await event("event-committee", {
    title: "Building committee meeting",
    kind: "slot",
    starts_at: await at(addDays(today, 4), "20:00"),
    ends_at: await at(addDays(today, 4), "21:00"),
    location: "Lobby",
  });
  await event("event-trip", { title: "School trip", kind: "all_day", start_on: addDays(today, 7) });
  await event("event-visit", {
    title: "Grandparents visit",
    kind: "days",
    start_on: addDays(today, 10),
    end_on: addDays(today, 12),
    note: "They arrive by train in the morning.",
  });
  for (const [key, who] of [
    ["guest-admin", { member_id: adminId, guest_name: null }],
    ["guest-adult", { member_id: adultId, guest_name: null }],
    ["guest-grandma", { member_id: null, guest_name: "Grandma Rina" }],
  ] as const) {
    await put("tasks.event_participants", {
      id: id(key),
      house_id: houseId,
      event_id: id("event-visit"),
      ...who,
    });
  }

  // 4. "Take out the trash", every Sunday and Wednesday from today, in turns.
  // Made once: after that the series is the testers' (they may have changed
  // or ended it "from now on"), and a later run only adds the dates it still
  // has that have no row yet, as the daily job would.
  const series = id("series-trash");
  const [existing] = await tx<{ starts_on: string; ends_on: string | null; deleted: boolean }[]>`
    select starts_on::text, ends_on::text, deleted_at is not null as deleted
    from tasks.series where id = ${series}`;
  if (existing?.deleted) return seedReminders(tx, written);
  const startsOn = existing?.starts_on ?? today;
  if (!existing) {
    await tx`
      insert into tasks.series (id, house_id, frequency, weekdays, starts_on, type, title, created_by)
      values (${series}, ${houseId}, 'weekly', '{0,3}', ${startsOn}, 'todo', 'Take out the trash', ${adminId})`;
    for (const [position, memberId] of [adminId, adultId].entries()) {
      await tx`
        insert into tasks.series_rotation (id, house_id, series_id, member_id, position)
        values (${id(`rotation-${position}`)}, ${houseId}, ${series}, ${memberId}, ${position})`;
    }
    await tx`
      insert into tasks.series_acceptances (id, house_id, series_id, member_id)
      values (${id("acceptance-admin")}, ${houseId}, ${series}, ${adminId})`;
  }
  const until = addDays(today, AHEAD_DAYS);
  const last = existing?.ends_on && existing.ends_on < until ? existing.ends_on : until;
  let number = 0;
  for (let day = startsOn; day <= last; day = addDays(day, 1)) {
    if (weekdayOf(day) !== 0 && weekdayOf(day) !== 3) continue;
    const turn = number % 2 === 0 ? adminId : adultId;
    if (day >= today) {
      // A date with any row (made by the job, or deleted "just this one") is left as it is.
      const [taken] = await tx<{ id: string }[]>`
        select id from tasks.tasks
        where (series_id = ${series} and occurs_on = ${day}) or id = ${id(`trash-${day}`)}`;
      if (!taken) {
        await tx`
          insert into tasks.tasks (id, house_id, type, title, due_on, status, assignee_id,
                                   assigned_by, series_id, occurs_on, occurrence_number, created_by)
          values (${id(`trash-${day}`)}, ${houseId}, 'todo', 'Take out the trash', ${day},
                  ${turn === adminId ? "accepted" : "waiting"}, ${turn}, ${adminId}, ${series},
                  ${day}, ${number}, ${adminId})`;
        written.tasks.push(id(`trash-${day}`));
      }
    }
    number += 1;
  }
  await seedReminders(tx, written);
}

/**
 * Spec 008 (T013): the seeded tasks' and events' reminder times, as the app
 * works them out (src/modules/tasks/rules/remind-at.ts): each keeps its
 * reminder ("1 day before" unless a tester changed it), and its time follows
 * the dates the seed just set, in Israel time, 09:00 for dates without a
 * time. One whose time has passed is handled, so nothing old is sent.
 */
export async function seedReminders(
  tx: postgres.TransactionSql,
  written: { tasks: string[]; events: string[] },
): Promise<void> {
  const zone = "Asia/Jerusalem";
  const daysBefore = tx`(case reminder when 'day_before' then 1 when 'two_days_before' then 2
    when 'week_before' then 7 else 0 end)`;
  await tx`
    update tasks.tasks set remind_at = case
        when reminder = 'none' or (starts_at is null and due_on is null) then null
        when starts_at is not null and reminder = 'hour_before' then starts_at - interval '1 hour'
        when starts_at is not null
          then ((starts_at at time zone ${zone}) - ${daysBefore} * interval '1 day') at time zone ${zone}
        else ((due_on - ${daysBefore}) + time '09:00') at time zone ${zone}
      end
    where id = any(${written.tasks}::uuid[])`;
  await tx`
    update tasks.events set remind_at = case
        when reminder = 'none' then null
        when starts_at is not null and reminder = 'hour_before' then starts_at - interval '1 hour'
        when starts_at is not null
          then ((starts_at at time zone ${zone}) - ${daysBefore} * interval '1 day') at time zone ${zone}
        else ((start_on - ${daysBefore}) + time '09:00') at time zone ${zone}
      end
    where id = any(${written.events}::uuid[])`;
  await tx`
    update tasks.tasks set reminded_for = case when remind_at <= now() then remind_at end
    where id = any(${written.tasks}::uuid[])`;
  await tx`
    update tasks.events set reminded_for = case when remind_at <= now() then remind_at end
    where id = any(${written.events}::uuid[])`;
}
