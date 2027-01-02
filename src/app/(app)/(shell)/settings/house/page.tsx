import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { isReleased, requireReleased } from "@/lib/release";
import { getFirstMonth } from "@/modules/finance";
import { Button, Card, FormWidth, PageBody, parseLook, parsePalette, Text, TopBar } from "@/ui";

import { DeleteHouse } from "./DeleteHouse";
import { HouseSettingsForm } from "./HouseSettingsForm";

/**
 * House settings (spec 002, AC-4.1; contracts/routes.md `/settings/house`):
 * name, emoji, cover photo and the house's colours, for every member who
 * signs in (admins and adults). Admins also see "Delete house" (AC-5.1, AC-5.6).
 * Once notifications are released, a link to the house's notification
 * defaults (spec 008, AC-4.5), and once the assistant is, a link to it (spec
 * 016, AC-1.1). Deleting a house that has money offers an
 * export first, without needing one (spec 011, AC-5.1).
 */
export default async function HouseSettingsPage() {
  await requireReleased("houses");
  const { user, member, house } = await requireMember();
  const t = await getTranslations("houseSettings");
  const assistant = await getTranslations("assistant");
  return (
    <>
      <TopBar title={t("title")} />
      <PageBody>
        <FormWidth>
          <HouseSettingsForm
            name={house.name}
            emoji={house.emoji}
            palette={parsePalette(house.accentPalette)}
            look={parseLook(house.look)}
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
          {(await isReleased("assistant")) ? (
            <Card as="section" labelledBy="house-assistant-title">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="house-assistant-title">
                  {assistant("title")}
                </Text>
                <Text tone="muted">{assistant("intro")}</Text>
                <Button href="/settings/house/assistant" variant="secondary">
                  {assistant("open")}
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
                {(await offersExport(user)) ? (
                  <div className="flex flex-col items-start gap-2">
                    <Button href="/money/export" variant="secondary" wrap>
                      {t("deleteExport")}
                    </Button>
                    <Text tone="muted">{t("deleteExportText")}</Text>
                  </div>
                ) : null}
                <DeleteHouse houseName={house.name} />
              </div>
            </Card>
          ) : null}
        </FormWidth>
      </PageBody>
    </>
  );
}

/** Only with money to export, and while the export screen itself is released. */
async function offersExport(user: SignedInUser): Promise<boolean> {
  if (!(await isReleased("finance")) || !(await isReleased("export"))) return false;
  return (await withUserTransaction(user, getFirstMonth)) !== null;
}
