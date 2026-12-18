import { getTranslations } from "next-intl/server";

import { Button, Card, CenteredCard, Steps, Text } from "@/ui";

import { notificationsPage } from "../../(shell)/notifications/notifications-server";
import { stepCount } from "../next-step";
import { setupReleases } from "../releases";
import { AllowNotifications } from "./AllowNotifications";

/**
 * "Install and notifications", the last guided step (spec 008, AC-1.1–AC-1.4;
 * research R12; contracts/routes.md `/setup/notifications`): how to add Homi
 * to the home screen on iPhone and on Android, then "Allow notifications"
 * where it can work. Allowing finishes the step; Skip goes home and leaves it
 * on the setup checklist (AC-1.5). Every member's own step; "page not found"
 * while notifications aren't released.
 */
export default async function NotificationsStepPage() {
  const { member } = await notificationsPage();
  const t = await getTranslations("setup");
  const released = await setupReleases();
  const total = stepCount(released);
  // An admin who made the house comes here as its last numbered step, as on
  // the other admin steps; a member who joined comes straight from "you",
  // which isn't numbered for them.
  const numbered = member.role === "admin";
  return (
    <CenteredCard>
      {numbered ? (
        <Steps current={total} total={total} label={t("steps", { current: total, total })} />
      ) : null}
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("notifications.title")}
        </Text>
        <Text tone="muted">{t("notifications.intro")}</Text>
      </div>
      <Card as="section" labelledBy="setup-iphone">
        <div className="flex flex-col gap-2">
          <Text variant="subtitle" as="h2" id="setup-iphone">
            {t("notifications.iphoneTitle")}
          </Text>
          <Text tone="muted">{t("notifications.iphone")}</Text>
        </div>
      </Card>
      <Card as="section" labelledBy="setup-android">
        <div className="flex flex-col gap-2">
          <Text variant="subtitle" as="h2" id="setup-android">
            {t("notifications.androidTitle")}
          </Text>
          <Text tone="muted">{t("notifications.android")}</Text>
        </div>
      </Card>
      <AllowNotifications publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY} />
      <Button href="/" variant="ghost" fullWidth>
        {t("skip")}
      </Button>
    </CenteredCard>
  );
}
