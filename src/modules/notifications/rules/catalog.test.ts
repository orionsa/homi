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
      "renewal_coming_up",
      "sheets_export_failed",
      "calendar_sync_stopped",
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
        renewal_coming_up: "documents",
        sheets_export_failed: "export",
        calendar_sync_stopped: "calendar",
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
        renewal_coming_up: ["take", "snooze_day", "snooze_week"],
        sheets_export_failed: [],
        calendar_sync_stopped: [],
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

describe("renewals (spec 010, data-model.md, Notifications)", () => {
  it("010 AC-9.6 Renewals is a setting type that follows the documents switch, with I'll take it and both snoozes", () => {
    expect(SETTING_TYPES).toContain("renewal_coming_up");
    expect(typeFeature("renewal_coming_up")).toBe("documents");
    expect(typeActions("renewal_coming_up")).toEqual(["take", "snooze_day", "snooze_week"]);
  });
});

describe("Google Sheets export (spec 011, research R10)", () => {
  it("011 AC-4.4 Google Sheets export is a setting type that follows the export switch, without buttons", () => {
    expect(SETTING_TYPES).toContain("sheets_export_failed");
    expect(typeFeature("sheets_export_failed")).toBe("export");
    expect(typeActions("sheets_export_failed")).toEqual([]);
  });
});

describe("Google Calendar (spec 013, research R8)", () => {
  it("013 AC-5.5 Google Calendar is a setting type that follows the calendar switch, without buttons", () => {
    expect(SETTING_TYPES).toContain("calendar_sync_stopped");
    expect(typeFeature("calendar_sync_stopped")).toBe("calendar");
    expect(typeActions("calendar_sync_stopped")).toEqual([]);
  });
});
