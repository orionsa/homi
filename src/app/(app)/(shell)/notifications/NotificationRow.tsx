import type { ListedNotification } from "@/modules/notifications";
import { NotificationRow as Row } from "@/ui";

import { notificationWhen, openedHref } from "./row-words";

/**
 * One notification in the list (spec 008, AC-2.3, AC-2.4, AC-2.7): its text,
 * when, and an unread mark; it opens the thing as it is now, even if since
 * deleted (the task's page says so). Its buttons come with T012.
 */
export function NotificationRow({
  notification,
  timeZone,
  unreadLabel,
}: {
  notification: ListedNotification;
  timeZone: string;
  unreadLabel: string;
}) {
  return (
    <Row
      title={notification.title}
      body={notification.body}
      when={notificationWhen(notification.createdAt, timeZone)}
      unread={!notification.read}
      unreadLabel={unreadLabel}
      href={openedHref(notification.link, notification.id)}
    />
  );
}
