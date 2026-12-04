import { describe, expect, it } from "vitest";

import { describeAnswer, jobCall } from "./run-job.ts";

describe("jobCall", () => {
  const env = { JOB_SECRET: "s".repeat(32), NEXT_PUBLIC_APP_URL: "http://localhost:3000/" };

  it("calls the job's address with the job secret, as Supabase Cron does", () => {
    expect(jobCall("heartbeat", env)).toEqual({
      url: "http://localhost:3000/api/jobs/heartbeat",
      headers: { Authorization: `Bearer ${"s".repeat(32)}`, "Content-Type": "application/json" },
    });
  });

  it("uses localhost:3000 when no app address is set", () => {
    const call = jobCall("heartbeat", { JOB_SECRET: env.JOB_SECRET });
    expect(typeof call === "string" ? call : call.url).toBe(
      "http://localhost:3000/api/jobs/heartbeat",
    );
  });

  it("asks for a job name, and refuses anything that isn't one", () => {
    expect(jobCall(undefined, env)).toMatch(/Name a job/);
    expect(jobCall("../health", env)).toMatch(/Name a job/);
  });

  it("names the missing secret", () => {
    expect(jobCall("heartbeat", {})).toMatch(/JOB_SECRET is missing/);
  });
});

describe("describeAnswer", () => {
  it("explains each answer in plain words", () => {
    expect(describeAnswer("heartbeat", 200)).toBe("heartbeat: done.");
    expect(describeAnswer("heartbeat", 401)).toMatch(/doesn't match/);
    expect(describeAnswer("heartbeat", 404)).toMatch(/no job with that name/);
    expect(describeAnswer("heartbeat", 500)).toMatch(/the job failed/);
  });
});
