/**
 * Scheduled jobs against the real database (spec 001, T026; research R16;
 * contracts/routes.md "POST /api/jobs/[job]").
 *
 * Calls the job endpoint's handler the way Supabase Cron calls the app, and
 * reads `platform.job_runs` afterwards. Also checks the schedule itself:
 * `heartbeat` every hour, sending nothing until the project's Vault
 * settings exist (they never do locally).
 */
import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import { createDb, type Database } from "@/lib/db/client";
import { handleJobRequest } from "@/lib/jobs/handler";
import { notificationsSendJob } from "@/lib/jobs/notificationsSend";
import { JOBS, type TransactionJob } from "@/lib/jobs/registry";

// Made at run time: no secret-looking value is ever committed.
const secret = randomBytes(32).toString("base64url");
const testJobs: string[] = [];
let db: Database;

function jobRequest(authorization?: string): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authorization !== undefined) headers.Authorization = authorization;
  return new Request("http://localhost/api/jobs/x", { method: "POST", headers, body: "{}" });
}

async function jobRun(job: string) {
  const { rows } = await sql<{
    last_started_at: Date | null;
    last_finished_at: Date | null;
    last_status: string | null;
  }>`select last_started_at, last_finished_at, last_status
     from platform.job_runs where job = ${job}`.execute(db);
  return rows[0];
}

beforeAll(() => {
  db = createDb({ connectionString: inject("databaseUrl") });
});

afterAll(async () => {
  if (testJobs.length > 0) {
    await sql`delete from platform.job_runs where job = any(${testJobs}::text[])`.execute(db);
  }
  await db.destroy();
});

describe("job endpoint", () => {
  it("FR-033 job endpoint rejects bad secrets", async () => {
    const job = vi.fn<TransactionJob>(async () => undefined);
    const registry = { heartbeat: job };
    const refused = [
      undefined,
      "",
      "Bearer",
      "Bearer ",
      `Bearer ${secret}x`,
      `Bearer ${secret.slice(0, -1)}`,
      `Basic ${secret}`,
      secret,
      `bearer ${secret}`,
    ];
    for (const authorization of refused) {
      const response = await handleJobRequest(jobRequest(authorization), "heartbeat", {
        secret,
        db,
        registry,
      });
      expect(response.status, `Authorization: ${String(authorization)}`).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
    }
    // Without the secret, an unknown job is refused too: callers can't probe job names.
    const probe = await handleJobRequest(jobRequest(), "no-such-job", { secret, db, registry });
    expect(probe.status).toBe(401);
    expect(job).not.toHaveBeenCalled();
  });

  it("FR-033 unknown job returns 404", async () => {
    for (const name of ["no-such-job", "constructor", "__proto__"]) {
      const response = await handleJobRequest(jobRequest(`Bearer ${secret}`), name, {
        secret,
        db,
      });
      expect(response.status, name).toBe(404);
      expect(await response.json()).toEqual({ error: "not found" });
    }
  });

  it("FR-033 heartbeat records a run", async () => {
    const before = new Date(Date.now() - 1000);
    const response = await handleJobRequest(jobRequest(`Bearer ${secret}`), "heartbeat", {
      secret,
      db,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ job: "heartbeat", status: "ok" });

    const run = await jobRun("heartbeat");
    expect(run?.last_status).toBe("ok");
    expect(run?.last_started_at!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(run?.last_finished_at!.getTime()).toBeGreaterThanOrEqual(
      run!.last_started_at!.getTime(),
    );
  });

  it("FR-033 a failing job is recorded as error, and its changes are undone", async () => {
    const name = `failing-${randomUUID()}`;
    const marker = `marker-${randomUUID()}`;
    testJobs.push(name, marker);
    const failing: TransactionJob = async (tx) => {
      await sql`insert into platform.job_runs (job) values (${marker})`.execute(tx);
      throw new Error("Something went wrong");
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const response = await handleJobRequest(jobRequest(`Bearer ${secret}`), name, {
        secret,
        db,
        registry: { [name]: failing },
      });
      expect(response.status).toBe(500);
      // Says only that it failed, never why.
      expect(await response.json()).toEqual({ job: name, status: "error" });
    } finally {
      quiet.mockRestore();
    }

    const run = await jobRun(name);
    expect(run?.last_status).toBe("error");
    expect(run?.last_started_at).not.toBeNull();
    expect(run?.last_finished_at).not.toBeNull();
    expect(await jobRun(marker)).toBeUndefined();
  });
});

describe("heartbeat schedule", () => {
  it("FR-033 heartbeat is scheduled every hour through platform.call_job_when_due", async () => {
    const { rows } = await sql<{ schedule: string; command: string; active: boolean }>`
      select schedule, command, active from cron.job where jobname = 'heartbeat'`.execute(db);
    expect(rows).toEqual([
      {
        schedule: "0 * * * *",
        command: "select platform.call_job_when_due('heartbeat')",
        active: true,
      },
    ]);
  });

  it("FR-033 the schedule sends nothing until the Vault settings exist", async () => {
    const { rows } = await sql<{ request: string | null }>`
      select platform.call_job('heartbeat')::text as request`.execute(db);
    expect(rows[0]?.request).toBeNull();
  });

  it("FR-033 only the database owner can send job calls", async () => {
    const { rows } = await sql<{ role: string; allowed: boolean }>`
      select role, has_function_privilege(role, 'platform.call_job(text)', 'execute') as allowed
      from unnest(array['anon', 'authenticated', 'service_role']) as role`.execute(db);
    expect(rows.every((row) => !row.allowed)).toBe(true);
    await expect(sql`select platform.call_job('../health')`.execute(db)).rejects.toThrow(
      /Not a job name/,
    );
  });
});

describe("notifications-send (spec 008)", () => {
  it("is registered, runs its own transactions, and is scheduled every minute", async () => {
    const job = JOBS["notifications-send"];
    expect(job).toBeDefined();
    expect(typeof job).toBe("object");
    expect(job).toHaveProperty("ownTransactions");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'notifications-send'`.execute(db);
    expect(rows).toEqual([
      { schedule: "* * * * *", command: "select platform.call_job_when_due('notifications-send')" },
    ]);
  });

  it("runs through the job endpoint and records a run", async () => {
    // Without push keys it sends nothing, and the run is still fine.
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const response = await handleJobRequest(jobRequest(`Bearer ${secret}`), "notifications-send", {
      secret,
      db,
      registry: {
        "notifications-send": notificationsSendJob(
          () => "local",
          () => null,
        ),
      },
    }).finally(() => quiet.mockRestore());
    expect(await response.json()).toEqual({ job: "notifications-send", status: "ok" });
    expect((await jobRun("notifications-send"))?.last_status).toBe("ok");
  });
});

describe("finance-bills-waiting (spec 008)", () => {
  it("is registered and scheduled every hour at minute 25", async () => {
    expect(typeof JOBS["finance-bills-waiting"]).toBe("function");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'finance-bills-waiting'`.execute(db);
    expect(rows).toEqual([
      {
        schedule: "25 * * * *",
        command: "select platform.call_job_when_due('finance-bills-waiting')",
      },
    ]);
  });
});

describe("tasks-unassigned-soon (spec 008)", () => {
  it("is registered and scheduled every hour at minute 20", async () => {
    expect(typeof JOBS["tasks-unassigned-soon"]).toBe("function");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'tasks-unassigned-soon'`.execute(db);
    expect(rows).toEqual([
      {
        schedule: "20 * * * *",
        command: "select platform.call_job_when_due('tasks-unassigned-soon')",
      },
    ]);
  });
});

describe("tasks-reminders (spec 008)", () => {
  it("is registered and scheduled every 5 minutes", async () => {
    expect(typeof JOBS["tasks-reminders"]).toBe("function");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'tasks-reminders'`.execute(db);
    expect(rows).toEqual([
      { schedule: "*/5 * * * *", command: "select platform.call_job_when_due('tasks-reminders')" },
    ]);
  });
});

describe("documents-renewals (spec 010)", () => {
  it("is registered and scheduled every hour at minute 35", async () => {
    expect(typeof JOBS["documents-renewals"]).toBe("function");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'documents-renewals'`.execute(db);
    expect(rows).toEqual([
      {
        schedule: "35 * * * *",
        command: "select platform.call_job_when_due('documents-renewals')",
      },
    ]);
  });
});

describe("google-sheets-refresh (spec 011)", () => {
  it("011 AC-3.8 is registered, runs its own transactions, and is scheduled every hour at minute 45", async () => {
    expect(JOBS["google-sheets-refresh"]).toHaveProperty("ownTransactions");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'google-sheets-refresh'`.execute(db);
    expect(rows).toEqual([
      {
        schedule: "45 * * * *",
        command: "select platform.call_job_when_due('google-sheets-refresh')",
      },
    ]);
  });
});

describe("google-calendar-sync (spec 013)", () => {
  it("013 AC-3.7 is registered, runs its own transactions, and is scheduled every 5 minutes", async () => {
    expect(JOBS["google-calendar-sync"]).toHaveProperty("ownTransactions");
    const { rows } = await sql<{ schedule: string; command: string }>`
      select schedule, command from cron.job where jobname = 'google-calendar-sync'`.execute(db);
    expect(rows).toEqual([
      {
        schedule: "*/5 * * * *",
        command: "select platform.call_job_when_due('google-calendar-sync')",
      },
    ]);
  });
});
