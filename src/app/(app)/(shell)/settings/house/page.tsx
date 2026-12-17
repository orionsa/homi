import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { photoUrl } from "@/lib/photos/paths";
import { isReleased, requireReleased } from "@/lib/release";
import { Button, Card, FormWidth, PageBody, parsePalette, Text, TopBar } from "@/ui";

import { DeleteHouse } from "./DeleteHouse";
import { HouseSettingsForm } from "./HouseSettingsForm";

/**
 * House settings (spec 002, AC-4.1; contracts/routes.md `/settings/house`):
 * name, emoji, cover photo and accent palette, for every member who signs in
 * (admins and adults). Admins also see "Delete house" (AC-5.1, AC-5.6).
 * Once notifications are released, a link to the house's notification
 * defaults (spec 008, AC-4.5).
 */
export default async function HouseSettingsPage() {
  await requireReleased("houses");
  const { member, house } = await requireMember();
  const t = await getTranslations("houseSettings");
  return (
    <>
      <TopBar title={t("title")} />
      <PageBody>
        <FormWidth>
          <HouseSettingsForm
            name={house.name}
            emoji={house.emoji}
            palette={parsePalette(house.accentPalette)}
            coverUrl={photoUrl(house.coverPhotoPath)}
          />
          {(await isReleased("notifications")) ? (
            <Card as="section" labelledBy="house-notifications-title">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="house-notifications-title">
                  {t("notifications.title")}
                </Text>
                <Text tone="muted">{t("notifications.intro")}</Text>
                <Button href="/settings/house/notifications" variant="secondary">
                  {t("notifications.open")}
                </Button>
              </div>
            </Card>
          ) : null}
          {member.role === "admin" ? (
            <Card as="section" labelledBy="delete-house-title">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="delete-house-title">
                  {t("deleteTitle")}
                </Text>
                <Text tone="muted">{t("deleteText")}</Text>
                <DeleteHouse houseName={house.name} />
              </div>
            </Card>
          ) : null}
        </FormWidth>
      </PageBody>
    </>
  );
}
