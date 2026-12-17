// The notifications module: devices, the notification list and outgoing
// queue, personal settings and quiet hours (spec 008,
// contracts/notifications-module.md). Other code imports only from here
// ("@/modules/notifications").
export { registerDevice, registerDeviceSchema, removeDevice, sendTest } from "./commands/devices";
export { enqueue, enqueueSchema, type EnqueueInput } from "./commands/enqueue";
export { markAllRead, markRead } from "./commands/markRead";
export { eraseMember, releaseMember } from "./commands/members";
export {
  addQuietPeriod,
  removeQuietPeriod,
  setTypeEnabled,
  typeEnabledSchema,
} from "./commands/settings";
export { withdraw, withdrawSchema } from "./commands/withdraw";
export { countUnread } from "./queries/countUnread";
export { getForAction, type NotificationForAction } from "./queries/getForAction";
export { getMySettings, type MySettings } from "./queries/getMySettings";
export {
  LIST_DAYS,
  listMine,
  PAGE_SIZE,
  type ListedNotification,
  type NotificationPage,
  type SubjectType,
} from "./queries/listMine";
export { CLAIM_LIMIT } from "./send/claim";
export { sendDue, type SendDueOptions, type SendDueResult } from "./send/sendDue";
export {
  fromDatabaseError,
  isNotificationError,
  NOTIFICATION_ERROR_CODES,
  NotificationError,
  refusalsAsNotificationErrors,
  type NotificationErrorCode,
} from "./errors";
export {
  PARAMS_SCHEMAS,
  writeNotification,
  type NotificationParams,
  type StoredNotification,
  type WritingContext,
  type WrittenNotification,
} from "./messages";
export {
  NOTIFICATION_ACTIONS,
  NOTIFICATION_TYPES,
  SETTING_TYPES,
  typeActions,
  typeFeature,
  type NotificationAction,
  type NotificationType,
  type SettingType,
} from "./rules/catalog";
export { deviceLabel } from "./rules/device-label";
export { quietUntil, type QuietPeriodRule } from "./rules/quiet";
export { MAX_ATTEMPTS, nextAttemptAt, RETRY_MINUTES } from "./rules/retry";
export {
  actionsSchema,
  authKeySchema,
  endpointSchema,
  linkSchema,
  notificationTypeSchema,
  p256dhSchema,
  quietPeriodSchema,
  settingTypeSchema,
  timeOfDaySchema,
  weekdaySchema,
  type QuietPeriod,
} from "./schemas";
