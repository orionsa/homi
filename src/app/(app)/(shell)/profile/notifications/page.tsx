import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { readDeviceCookie } from "@/lib/notifications/device-cookie";
import { getMySettings } from "@/modules/notifications";
import { Card, FormWidth, PageBody, Text, TopBar } from "@/ui";

import { notificationsPage } from "../../notifications/notifications-server";
import { ThisDevice } from "./ThisDevice";

/**
 * Profile → Notifications (spec 008, AC-1.6; contracts/routes.md
 * `/profile/notifications`): this device on or off, "Send a test", and how
 * many of the person's devices get notifications. "Page not found" while
 * notifications aren't released (AC-7.4).
 */
export default async function ProfileNotificationsPage() {
  const { user } = await notificationsPage();
  const t = await getTranslations("profile");
  const deviceId = await readDeviceCookie();
  const settings = await withUserTransaction(user, (tx) => getMySettings(tx, deviceId));
  return (
    <>
      <TopBar title={t("notifications.title")} back={{ href: "/profile", label: t("back") }} />
      <PageBody>
        <FormWidth>
          <Card as="section" labelledBy="this-device">
            <div className="flex flex-col gap-3">
              <Text variant="subtitle" as="h2" id="this-device">
                {t("notifications.thisDevice")}
              </Text>
              <ThisDevice
                on={settings.thisDeviceOn}
                deviceCount={settings.deviceCount}
                publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}
              />
            </div>
          </Card>
        </FormWidth>
      </PageBody>
    </>
  );
}
