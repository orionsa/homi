import type { ListedNotification, NotificationAction } from "@/modules/notifications";
import { NotificationRow as Row } from "@/ui";

import { NotificationButtons } from "./NotificationButtons";
import { notificationWhen, openedHref } from "./row-words";

/**
 * One notification in the list (spec 008, AC-2.3, AC-2.4, AC-2.7): its text,
 * when, and an unread mark; it opens the thing as it is now, even if since
 * deleted (the task's page says so). Under it, its buttons that still
 * apply (AC-2.7, T012).
 */
export function NotificationRow({
  notification,
  actions,
  timeZone,
  unreadLabel,
}: {
  notification: ListedNotification;
  /** Its buttons that still apply. */
  actions: readonly NotificationAction[];
  timeZone: string;
  unreadLabel: string;
}) {
  const href = openedHref(notification.link, notification.id);
  return (
    <>
      <Row
        title={notification.title}
        body={notification.body}
        when={notificationWhen(notification.createdAt, timeZone)}
        unread={!notification.read}
        unreadLabel={unreadLabel}
        href={href}
      />
      {actions.length > 0 ? (
        <NotificationButtons id={notification.id} actions={actions} href={href} />
      ) : null}
    </>
  );
}
