import { describe, expect, it } from "vitest";

import { TASK_STATUSES, type TaskStatus } from "../schemas";
import { allowedButtons, nextStatus, type TaskAction } from "./status";

// Spec 007, research R2: data-model.md's "Status changes" table, every pair
// of status and action. A dash means the action is refused from that status.
const TABLE: Record<Exclude<TaskAction, "undoDone">, Record<TaskStatus, TaskStatus | "-">> = {
  take: { open: "accepted", waiting: "-", accepted: "-", done: "-", cancelled: "-" },
  assignSelf: {
    open: "accepted",
    waiting: "accepted",
    accepted: "accepted",
    done: "-",
    cancelled: "-",
  },
  assignOther: {
    open: "waiting",
    waiting: "waiting",
    accepted: "waiting",
    done: "-",
    cancelled: "-",
  },
  unassign: { open: "-", waiting: "open", accepted: "open", done: "-", cancelled: "-" },
  accept: { open: "-", waiting: "accepted", accepted: "-", done: "-", cancelled: "-" },
  decline: { open: "-", waiting: "open", accepted: "-", done: "-", cancelled: "-" },
  markDone: { open: "done", waiting: "done", accepted: "done", done: "-", cancelled: "-" },
  cancel: {
    open: "cancelled",
    waiting: "cancelled",
    accepted: "cancelled",
    done: "-",
    cancelled: "-",
  },
  memberRemoved: { open: "-", waiting: "open", accepted: "open", done: "-", cancelled: "-" },
};

describe("task statuses (research R2)", () => {
  for (const [action, row] of Object.entries(TABLE)) {
    for (const status of TASK_STATUSES) {
      const expected = row[status];
      it(`${action} from ${status} → ${expected === "-" ? "refused" : expected}`, () => {
        expect(nextStatus(status, action as TaskAction)).toBe(expected === "-" ? null : expected);
      });
    }
  }

  it("not done after all goes back to the status before", () => {
    for (const before of ["open", "waiting", "accepted"] as const) {
      expect(
        nextStatus("done", "undoDone", { statusBeforeDone: before, assigneeActive: true }),
      ).toBe(before);
    }
  });

  it("not done after all opens the task if its assignee has left since", () => {
    expect(
      nextStatus("done", "undoDone", { statusBeforeDone: "accepted", assigneeActive: false }),
    ).toBe("open");
    expect(
      nextStatus("done", "undoDone", { statusBeforeDone: "waiting", assigneeActive: false }),
    ).toBe("open");
    expect(
      nextStatus("done", "undoDone", { statusBeforeDone: "open", assigneeActive: false }),
    ).toBe("open");
  });

  it("not done after all is only for a done task with the status before", () => {
    for (const status of ["open", "waiting", "accepted", "cancelled"] as const) {
      expect(
        nextStatus(status, "undoDone", { statusBeforeDone: "open", assigneeActive: true }),
      ).toBeNull();
    }
    expect(nextStatus("done", "undoDone")).toBeNull();
    expect(
      nextStatus("done", "undoDone", { statusBeforeDone: null, assigneeActive: true }),
    ).toBeNull();
    expect(
      nextStatus("done", "undoDone", { statusBeforeDone: "done", assigneeActive: true }),
    ).toBeNull();
  });
});

describe("the buttons a task's page offers", () => {
  const me = "me";
  it("an open task: take, done, cancel", () => {
    expect(allowedButtons({ status: "open", assigneeId: null }, me)).toEqual([
      "take",
      "markDone",
      "cancel",
    ]);
  });
  it("waiting for me: accept and decline too", () => {
    expect(allowedButtons({ status: "waiting", assigneeId: me }, me)).toEqual([
      "accept",
      "decline",
      "markDone",
      "cancel",
    ]);
  });
  it("waiting for someone else: no accept or decline", () => {
    expect(allowedButtons({ status: "waiting", assigneeId: "other" }, me)).toEqual([
      "markDone",
      "cancel",
    ]);
  });
  it("accepted: done, cancel; done: not done after all; cancelled: nothing", () => {
    expect(allowedButtons({ status: "accepted", assigneeId: "other" }, me)).toEqual([
      "markDone",
      "cancel",
    ]);
    expect(allowedButtons({ status: "done", assigneeId: null }, me)).toEqual(["undoDone"]);
    expect(allowedButtons({ status: "cancelled", assigneeId: null }, me)).toEqual([]);
  });
});
