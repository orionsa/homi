import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { photoUrl } from "@/lib/photos/paths";
import { requireReleased } from "@/lib/release";
import { ArrowLeft, Button, Card, parsePalette, Text } from "@/ui";

import { DeleteHouse } from "./DeleteHouse";
import { HouseSettingsForm } from "./HouseSettingsForm";

/**
 * House settings (spec 002, AC-4.1; contracts/routes.md `/settings/house`):
 * name, emoji, cover photo and accent palette, for every member who signs in
 * (admins and adults). Admins also see "Delete house" (AC-5.1, AC-5.6).
 */
export default async function HouseSettingsPage() {
  await requireReleased("houses");
  const { member, house } = await requireMember();
  const t = await getTranslations("houseSettings");
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("title")}
      </Text>
      <HouseSettingsForm
        name={house.name}
        emoji={house.emoji}
        palette={parsePalette(house.accentPalette)}
        coverUrl={photoUrl(house.coverPhotoPath)}
      />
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
    </main>
  );
}
