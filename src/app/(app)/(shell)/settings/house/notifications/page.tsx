import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { getHouseDefaults } from "@/modules/tasks";
import { FormWidth, PageBody, Text, TopBar } from "@/ui";

import { notificationsPage } from "../../../notifications/notifications-server";
import { DefaultsForm } from "./DefaultsForm";

/**
 * House settings → Notification defaults (spec 008, AC-4.5;
 * contracts/routes.md `/settings/house/notifications`): the reminder new
 * tasks and new events start with. "Page not found" while notifications
 * aren't released (AC-7.4).
 */
export default async function HouseNotificationDefaultsPage() {
  const { user } = await notificationsPage();
  const t = await getTranslations("houseSettings");
  const defaults = await withUserTransaction(user, (tx) => getHouseDefaults(tx));
  return (
    <>
      <TopBar
        title={t("notifications.title")}
        back={{ href: "/settings/house", label: t("back") }}
      />
      <PageBody>
        <FormWidth>
          <Text tone="muted">{t("notifications.intro")}</Text>
          <DefaultsForm
            taskReminder={defaults.taskReminder}
            eventReminder={defaults.eventReminder}
          />
        </FormWidth>
      </PageBody>
    </>
  );
}
