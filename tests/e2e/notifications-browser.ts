import { randomBytes, randomUUID } from "node:crypto";

import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";

/**
 * Notifications in the tests' browsers (spec 008, research R16). A test
 * browser can't make a real push subscription (that needs Google's or
 * Apple's push service), so this stands in for it: the browser reports the
 * chosen permission, and subscribing hands back a made-up subscription on a
 * push-service address. The app's server, run with HOMI_FAKE_PUSH
 * (playwright.config.ts), accepts every push without sending it anywhere.
 * Service workers are blocked in the test browsers (playwright.config.ts),
 * so the worker's registration is a stand-in too.
 *
 * `permission`: what the browser answers when asked ("granted" or "denied").
 * `blocked`: notifications were blocked before the person opened Homi.
 */
export async function fakeNotifications(
  context: BrowserContext,
  permission: "granted" | "denied",
  { blocked = false }: { blocked?: boolean } = {},
): Promise<{ endpoint: string }> {
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomUUID()}`;
  const keys = {
    p256dh: `B${randomBytes(64).toString("base64url")}`,
    auth: randomBytes(16).toString("base64url"),
  };
  await context.addInitScript(
    ({ permission, blocked, endpoint, keys }) => {
      if (!("Notification" in window) || !("PushManager" in window)) return;
      // Before the browser is asked: "default", or "denied" when blocked earlier.
      let answer: NotificationPermission = blocked
        ? "denied"
        : localStorage.getItem("e2e-permission") === "asked"
          ? permission
          : "default";
      Object.defineProperty(Notification, "permission", { get: () => answer, configurable: true });
      Notification.requestPermission = async () => {
        localStorage.setItem("e2e-permission", "asked");
        answer = permission;
        return permission;
      };
      const subscription = {
        endpoint,
        expirationTime: null,
        options: { userVisibleOnly: true, applicationServerKey: null },
        getKey: () => null,
        toJSON: () => ({ endpoint, expirationTime: null, keys }),
        unsubscribe: async () => {
          localStorage.removeItem("e2e-subscribed");
          return true;
        },
      };
      PushManager.prototype.subscribe = async function () {
        localStorage.setItem("e2e-subscribed", "yes");
        return subscription as unknown as PushSubscription;
      };
      PushManager.prototype.getSubscription = async function () {
        return localStorage.getItem("e2e-subscribed") === "yes"
          ? (subscription as unknown as PushSubscription)
          : null;
      };
      const registration = {
        scope: `${location.origin}/`,
        active: null,
        pushManager: Object.create(PushManager.prototype) as PushManager,
      } as unknown as ServiceWorkerRegistration;
      const workers = ServiceWorkerContainer.prototype;
      workers.register = async () => registration;
      workers.getRegistration = async () => registration;
      Object.defineProperty(workers, "ready", {
        get: () => Promise.resolve(registration),
        configurable: true,
      });
    },
    { permission, blocked, endpoint, keys },
  );
  return { endpoint };
}

function databaseUrl(): string {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL isn't set: run npm run setup:local first.");
  return value;
}

/** A member's devices, as the database holds them. */
export async function devicesOf(
  memberId: string,
): Promise<{ endpoint: string; label: string; deleted_at: Date | null }[]> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    return await sql<{ endpoint: string; label: string; deleted_at: Date | null }[]>`
      select endpoint, label, deleted_at from notifications.push_subscriptions
      where member_id = ${memberId} order by created_at`;
  } finally {
    await sql.end();
  }
}

/** A member's notifications of one type, newest first. */
export async function notificationsOf(
  memberId: string,
  type: string,
): Promise<{ id: string; sent_at: Date | null; read_at: Date | null }[]> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    return await sql<{ id: string; sent_at: Date | null; read_at: Date | null }[]>`
      select id, sent_at, read_at from notifications.queue
      where member_id = ${memberId} and type = ${type} order by created_at desc`;
  } finally {
    await sql.end();
  }
}

/** Marks a member's "Install and notifications" step finished, or not, straight in the database. */
export async function finishNotificationsStep(houseId: string, memberId: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`insert into identity.setup_steps (house_id, step, member_id)
      values (${houseId}, 'notifications', ${memberId}) on conflict do nothing`;
  } finally {
    await sql.end();
  }
}

/**
 * A notification in a member's list, straight in the database, as if it had
 * been made while their phone was off (never pushed). Answers its id.
 */
export async function addNotificationTo(
  houseId: string,
  memberId: string,
  notification: {
    type: string;
    params?: Record<string, unknown>;
    link: string;
    actorMemberId?: string | null;
    subject?: { type: string; id: string } | null;
    /** The buttons it offers. */
    actions?: string[];
    /** When its phone notification may go; null (the default) for never. */
    deliverAfter?: Date | null;
  },
): Promise<string> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into notifications.queue
        (house_id, member_id, type, actor_member_id, subject_type, subject_id, params, link, actions,
         deliver_after)
      values (${houseId}, ${memberId}, ${notification.type}, ${notification.actorMemberId ?? null},
              ${notification.subject?.type ?? null}, ${notification.subject?.id ?? null},
              ${sql.json((notification.params ?? {}) as postgres.JSONValue)}, ${notification.link},
              ${notification.actions ?? []}, ${notification.deliverAfter ?? null})
      returning id`;
    return row!.id;
  } finally {
    await sql.end();
  }
}

/** When a notification was read, or null. */
export async function readAtOf(id: string): Promise<Date | null> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ read_at: Date | null }[]>`
      select read_at from notifications.queue where id = ${id}`;
    return row?.read_at ?? null;
  } finally {
    await sql.end();
  }
}

/** Deletes a task (soft), straight in the database. */
export async function deleteTask(taskId: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update tasks.tasks set deleted_at = now() where id = ${taskId}`;
  } finally {
    await sql.end();
  }
}

/** A task's status and assignee, as the database holds them. */
export async function taskStatusOf(
  taskId: string,
): Promise<{ status: string; assignee_id: string | null }> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ status: string; assignee_id: string | null }[]>`
      select status, assignee_id from tasks.tasks where id = ${taskId}`;
    return row!;
  } finally {
    await sql.end();
  }
}

/** Gives a task to someone else, accepted, straight in the database (as if they took it). */
export async function giveTaskTo(taskId: string, memberId: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update tasks.tasks set status = 'accepted', assignee_id = ${memberId},
      assigned_by = ${memberId} where id = ${taskId}`;
  } finally {
    await sql.end();
  }
}

/** Sets a house's reminder defaults straight in the database (spec 008, T013). */
export async function setHouseDefaultsOf(
  houseId: string,
  taskReminder: string,
  eventReminder: string,
): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into tasks.house_defaults (house_id, task_reminder, event_reminder)
      values (${houseId}, ${taskReminder}, ${eventReminder})
      on conflict (house_id) where deleted_at is null
      do update set task_reminder = excluded.task_reminder, event_reminder = excluded.event_reminder`;
  } finally {
    await sql.end();
  }
}

/** A task's or event's reminder, as saved. */
export async function reminderOf(table: "tasks" | "events", id: string): Promise<string> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ reminder: string }[]>`
      select reminder from ${sql(`tasks.${table}`)} where id = ${id}`;
    return row!.reminder;
  } finally {
    await sql.end();
  }
}

/** Makes a task's reminder due a minute ago, straight in the database (spec 008, T014). */
export async function reminderDueNow(taskId: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update tasks.tasks set remind_at = now() - interval '1 minute', reminded_for = null
      where id = ${taskId}`;
  } finally {
    await sql.end();
  }
}

/** Runs one of the app's scheduled jobs now, as Supabase Cron does. */
export async function runJob(baseURL: string, job: string): Promise<void> {
  const secret = process.env.JOB_SECRET;
  if (!secret) throw new Error("JOB_SECRET isn't set: run npm run setup:local first.");
  const response = await fetch(new URL(`/api/jobs/${job}`, baseURL), {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(`The ${job} job answered HTTP ${response.status}.`);
}

/** A phone of a member's that gets notifications, straight in the database (sent nowhere: HOMI_FAKE_PUSH). */
export async function addDeviceTo(houseId: string, memberId: string): Promise<string> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
      values (${houseId}, ${memberId}, ${`https://fcm.googleapis.com/fcm/send/e2e-${randomUUID()}`},
              ${`B${randomBytes(64).toString("base64url")}`}, ${randomBytes(16).toString("base64url")},
              'Test phone')
      returning id`;
    return row!.id;
  } finally {
    await sql.end();
  }
}

export type QueueRow = {
  id: string;
  type: string;
  params: Record<string, unknown>;
  deliver_after: Date | null;
  sent_at: Date | null;
  withdrawn_at: Date | null;
};

/** A member's notifications, newest first, as the database holds them. */
export async function queueOf(memberId: string): Promise<QueueRow[]> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    return await sql<QueueRow[]>`
      select id, type, params, deliver_after, sent_at, withdrawn_at from notifications.queue
      where member_id = ${memberId} and deleted_at is null order by created_at desc`;
  } finally {
    await sql.end();
  }
}

/** Which of a member's notifications went to a device. */
export async function pushedOf(memberId: string): Promise<string[]> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ queue_id: string }[]>`
      select queue_id from notifications.deliveries
      where member_id = ${memberId} and sent_at is not null`;
    return rows.map((row) => row.queue_id);
  } finally {
    await sql.end();
  }
}

/**
 * The member's quiet hours end now: what waited for them may go. (Waiting
 * for the real end would take hours; the time each waits for is checked
 * where it's set, in tests/integration.)
 */
export async function endQuietHoursOf(memberId: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update notifications.queue set deliver_after = now() - interval '1 second'
      where member_id = ${memberId} and deliver_after > now()`;
  } finally {
    await sql.end();
  }
}

/** Sets a house's time zone, straight in the database. */
export async function setHouseTimeZone(houseId: string, timeZone: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update identity.houses set time_zone = ${timeZone} where id = ${houseId}`;
  } finally {
    await sql.end();
  }
}

/**
 * Lets a night pass for one member's kept Google spreadsheet (spec 011), so
 * the next run of its job refreshes it, first of all. The job waits for 03:00
 * on the house's clocks; between midnight and then, the house moves to where
 * it's morning.
 */
export async function letCopyNightPass(memberId: string): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`
      update google.spreadsheets set last_refreshed_at = '2001-01-01'
      where member_id = ${memberId} and keep_up_to_date`;
    await sql`
      update google.export_runs set started_at = started_at - interval '2 days'
      where member_id = ${memberId} and kind = 'refresh'`;
    await sql`
      update identity.houses h set time_zone = 'Asia/Tokyo'
      from identity.members m
      where m.id = ${memberId} and h.id = m.house_id
        and extract(hour from now() at time zone h.time_zone) < 3`;
  } finally {
    await sql.end();
  }
}

/** What Homi stores of one member's access to Google (spec 011): encrypted, and never to be seen. */
export async function sealedAccessOf(memberId: string): Promise<Buffer> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ secret: Buffer }[]>`
      select t.secret from google.drive_tokens t
      join google.drive_connections c on c.id = t.connection_id
      where c.member_id = ${memberId} and c.ended_at is null`;
    return row!.secret;
  } finally {
    await sql.end();
  }
}
