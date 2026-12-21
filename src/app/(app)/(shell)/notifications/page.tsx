import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { listMine, type NotificationAction } from "@/modules/notifications";
import { Bell, Button, EmptyState, FormWidth, PageBody, TopBar } from "@/ui";

import { documentsReleased } from "../documents/documents-server";
import { actionsThatApply } from "./act";
import { MarkAllRead } from "./MarkAllRead";
import { notificationsPage } from "./notifications-server";
import { NotificationRow } from "./NotificationRow";

const paramsSchema = z.object({ before: z.uuid().optional().catch(undefined) });

/**
 * The notification list (spec 008, AC-2.1–AC-2.5, AC-2.7, AC-2.8;
 * contracts/routes.md `/notifications`): the person's notifications from the
 * last 90 days, newest first, 30 at a time with "Older notifications"
 * (`?before=<id>`). Each row opens its link and is marked read on the way
 * (`?n=`); under it, its buttons that still apply (AC-2.7, AC-3.8); "Mark
 * all as read" when any is unread. "Page not found" while
 * notifications aren't released (AC-7.4).
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, house, member } = await notificationsPage();
  const { before } = paramsSchema.parse(await searchParams);
  const t = await getTranslations("notifications.list");
  // A renewal's buttons only while documents are released (spec 010, AC-8.6).
  const renewalsOn = await documentsReleased();
  const { page, actions } = await withUserTransaction(user, async (tx) => {
    const page = await listMine(tx, { before });
    // Each row's buttons that still apply (AC-2.7), each subject read once.
    const states = new Map<string, unknown>();
    const actions = new Map<string, NotificationAction[]>();
    for (const notification of page.notifications) {
      actions.set(
        notification.id,
        await actionsThatApply(tx, notification, member.id, states, renewalsOn),
      );
    }
    return { page, actions };
  });
  const anyUnread = page.notifications.some((notification) => !notification.read);

  return (
    <>
      <TopBar title={t("title")} />
      <PageBody>
        <FormWidth>
          <div className="flex flex-col gap-3">
            {anyUnread ? (
              <div>
                <MarkAllRead />
              </div>
            ) : null}
            {page.notifications.length === 0 ? (
              <EmptyState icon={Bell} title={t("empty")} />
            ) : (
              <ul className="flex flex-col" aria-label={t("label")}>
                {page.notifications.map((notification) => (
                  <li key={notification.id} className="border-b border-border last:border-b-0">
                    <NotificationRow
                      notification={notification}
                      actions={actions.get(notification.id) ?? []}
                      timeZone={house.timeZone}
                      unreadLabel={t("unread")}
                    />
                  </li>
                ))}
              </ul>
            )}
            {page.next ? (
              <div>
                <Button href={`/notifications?before=${page.next}`} variant="secondary">
                  {t("older")}
                </Button>
              </div>
            ) : null}
          </div>
        </FormWidth>
      </PageBody>
    </>
  );
}
