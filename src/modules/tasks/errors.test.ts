import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import { fromDatabaseError, refusalsAsTaskErrors, TASK_ERROR_CODES, TaskError } from "./errors";

describe("tasks errors", () => {
  it("every code has a message in both languages", () => {
    for (const code of TASK_ERROR_CODES) {
      expect(en.tasksErrors[code], code).toBeTruthy();
      expect(he.tasksErrors[code], code).toBeTruthy();
    }
    expect(Object.keys(en.tasksErrors).sort()).toEqual([...TASK_ERROR_CODES].sort());
    expect(Object.keys(he.tasksErrors).sort()).toEqual([...TASK_ERROR_CODES].sort());
  });

  it("turns the database's refusals into codes", () => {
    expect(fromDatabaseError({ code: "42501" })).toEqual(new TaskError("not-allowed"));
    expect(fromDatabaseError({ code: "23503" })).toEqual(new TaskError("not-found"));
    expect(fromDatabaseError({ code: "23514", constraint_name: "tasks_title_check" })).toEqual(
      new TaskError("invalid"),
    );
    expect(fromDatabaseError({ code: "23514", constraint_name: "ends_after_start" })).toEqual(
      new TaskError("bad-times"),
    );
    expect(fromDatabaseError({ code: "23514", constraint_name: "photos_at_most_ten" })).toEqual(
      new TaskError("too-many-photos"),
    );
  });

  it("leaves a broken rule of the module's own as a real fault", () => {
    expect(fromDatabaseError({ code: "23514", constraint_name: "status_and_assignee" })).toBeNull();
    expect(fromDatabaseError(new Error("boom"))).toBeNull();
    expect(fromDatabaseError("text")).toBeNull();
  });

  it("refusalsAsTaskErrors rethrows refusals as codes and faults as they are", async () => {
    await expect(refusalsAsTaskErrors(() => Promise.reject({ code: "23503" }))).rejects.toEqual(
      new TaskError("not-found"),
    );
    const fault = new Error("connection lost");
    await expect(refusalsAsTaskErrors(() => Promise.reject(fault))).rejects.toBe(fault);
    await expect(refusalsAsTaskErrors(() => Promise.resolve(3))).resolves.toBe(3);
  });

  it("a 'changed' refusal says how the task is now", () => {
    const error = new TaskError("changed", { status: "accepted", assigneeId: "someone" });
    expect(error.now).toEqual({ status: "accepted", assigneeId: "someone" });
  });
});
