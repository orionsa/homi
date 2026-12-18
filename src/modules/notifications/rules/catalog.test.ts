import { describe, expect, it } from "vitest";

import {
  NOTIFICATION_ACTIONS,
  NOTIFICATION_TYPES,
  SETTING_TYPES,
  typeActions,
  typeFeature,
} from "./catalog";

describe("the catalog (research R6)", () => {
  it("has a type per catalog row, plus test and summary", () => {
    expect(NOTIFICATION_TYPES).toEqual([
      "task_asked",
      "task_answered",
      "task_reminder",
      "task_unassigned_soon",
      "task_comment",
      "event_reminder",
      "going_shopping",
      "bill_waiting",
      "budget_alert",
      "test",
      "summary",
    ]);
    expect(SETTING_TYPES).toEqual(
      NOTIFICATION_TYPES.filter((type) => type !== "test" && type !== "summary"),
    );
  });

  it("each type needs its feature's switch: tasks, shopping or money", () => {
    expect(Object.fromEntries(NOTIFICATION_TYPES.map((type) => [type, typeFeature(type)]))).toEqual(
      {
        task_asked: "tasks",
        task_answered: "tasks",
        task_reminder: "tasks",
        task_unassigned_soon: "tasks",
        task_comment: "tasks",
        event_reminder: "tasks",
        going_shopping: "shopping",
        bill_waiting: "finance",
        budget_alert: "dashboard",
        test: null,
        summary: null,
      },
    );
  });

  it("each type offers the buttons of its catalog row", () => {
    expect(Object.fromEntries(NOTIFICATION_TYPES.map((type) => [type, typeActions(type)]))).toEqual(
      {
        task_asked: ["accept", "decline"],
        task_answered: [],
        task_reminder: ["done"],
        task_unassigned_soon: ["take"],
        task_comment: [],
        event_reminder: [],
        going_shopping: ["open_list"],
        bill_waiting: ["paid", "enter_amount"],
        budget_alert: [],
        test: [],
        summary: [],
      },
    );
    for (const type of NOTIFICATION_TYPES) {
      for (const action of typeActions(type)) expect(NOTIFICATION_ACTIONS).toContain(action);
    }
  });
});

describe("budget alerts (spec 009, research R4)", () => {
  it("009 AC-2.9 Budget alerts is a setting type that follows the dashboard switch", () => {
    expect(SETTING_TYPES).toContain("budget_alert");
    expect(typeFeature("budget_alert")).toBe("dashboard");
    expect(typeActions("budget_alert")).toEqual([]);
  });
});
