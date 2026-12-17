import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { readDeviceCookie } from "@/lib/notifications/device-cookie";
import { isReleased } from "@/lib/release";
import { getMySettings, SETTING_TYPES, typeFeature } from "@/modules/notifications";
import { Card, FormWidth, PageBody, Text, TopBar } from "@/ui";

import { notificationsPage } from "../../notifications/notifications-server";
import { QuietPeriods } from "./QuietPeriods";
import { ThisDevice } from "./ThisDevice";
import { TypesForm } from "./TypesForm";

/**
 * Profile → Notifications (spec 008, AC-1.6; contracts/routes.md
 * `/profile/notifications`): this device on or off, "Send a test", and how
 * many of the person's devices get notifications; which types come to the
 * devices (AC-5.1: the types of released features), and quiet hours on the
 * house's clocks (AC-5.3, AC-5.7). "Page not found" while notifications
 * aren't released (AC-7.4).
 */
export default async function ProfileNotificationsPage() {
  const { user, house } = await notificationsPage();
  const t = await getTranslations("profile");
  const deviceId = await readDeviceCookie();
  const settings = await withUserTransaction(user, (tx) => getMySettings(tx, deviceId));
  const types: (typeof SETTING_TYPES)[number][] = [];
  for (const type of SETTING_TYPES) {
    const feature = typeFeature(type);
    if (feature === null || (await isReleased(feature))) types.push(type);
  }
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
          <Card as="section" labelledBy="notification-types">
            <div className="flex flex-col gap-3">
              <Text variant="subtitle" as="h2" id="notification-types">
                {t("notifications.types.title")}
              </Text>
              <Text tone="muted">{t("notifications.types.intro")}</Text>
              <TypesForm types={types} off={settings.typesOff} />
            </div>
          </Card>
          <Card as="section" labelledBy="quiet-hours">
            <div className="flex flex-col gap-3">
              <Text variant="subtitle" as="h2" id="quiet-hours">
                {t("notifications.quiet.title")}
              </Text>
              <Text tone="muted">{t("notifications.quiet.intro", { zone: house.timeZone })}</Text>
              <QuietPeriods periods={settings.quietPeriods} />
            </div>
          </Card>
        </FormWidth>
      </PageBody>
    </>
  );
}
