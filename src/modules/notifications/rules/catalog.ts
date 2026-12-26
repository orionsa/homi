import type { Feature } from "@/lib/release";

/**
 * The notification catalog (spec 008, research R6; docs/product/notifications.md).
 * One type per catalog row and per personal setting, plus `test` ("Notifications
 * are on") and `summary` ("<n> new notifications in Homi"), which have no setting.
 * The same list as `notifications.is_type` (last changed by migration 0047).
 */
export const NOTIFICATION_TYPES = [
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
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** The types a person can turn off in personal settings (AC-5.1): every type but `test` and `summary`. */
export const SETTING_TYPES = [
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
] as const satisfies readonly NotificationType[];

export type SettingType = (typeof SETTING_TYPES)[number];

/**
 * The buttons a notification can carry (research R7): Accept, Decline, I'll
 * take it, Done and Paid act; Open list and Enter amount open a page. Spec
 * 010 (research R6): Remind me tomorrow and Remind me in a week snooze a
 * "Renewal coming up".
 */
export const NOTIFICATION_ACTIONS = [
  "accept",
  "decline",
  "take",
  "done",
  "paid",
  "open_list",
  "enter_amount",
  "snooze_day",
  "snooze_week",
] as const;

export type NotificationAction = (typeof NOTIFICATION_ACTIONS)[number];

/** The feature switch a type needs besides `notifications` (FR-018; spec edge case). */
const FEATURE_OF: Record<NotificationType, Feature | null> = {
  task_asked: "tasks",
  task_answered: "tasks",
  task_reminder: "tasks",
  task_unassigned_soon: "tasks",
  task_comment: "tasks",
  event_reminder: "tasks",
  going_shopping: "shopping",
  bill_waiting: "finance",
  // Spec 009 (research R4): "Budget alerts" shows in personal settings only
  // while the dashboard is released; the dashboard itself needs `finance`.
  budget_alert: "dashboard",
  // Spec 010 (data-model.md, Notifications): "Renewals" while documents are released.
  renewal_coming_up: "documents",
  // Spec 011 (research R10): "Google Sheets export" while the export is released.
  sheets_export_failed: "export",
  // Spec 013 (research R8): "Google Calendar" while its sync is released.
  calendar_sync_stopped: "calendar",
  test: null,
  summary: null,
};

/**
 * The buttons each type may offer (research R6, R7). A notification carries
 * a subset: a reminder offers Done only for a to-do, a bill Paid or Enter
 * amount depending on the bill.
 */
const ACTIONS_OF: Record<NotificationType, readonly NotificationAction[]> = {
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
};

/** The feature switch a type needs besides `notifications`, or null for `test` and `summary`. */
export function typeFeature(type: NotificationType): Feature | null {
  return FEATURE_OF[type];
}

/** The buttons a type may offer. */
export function typeActions(type: NotificationType): readonly NotificationAction[] {
  return ACTIONS_OF[type];
}
