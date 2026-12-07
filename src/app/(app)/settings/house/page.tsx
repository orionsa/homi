import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { photoUrl } from "@/lib/photos/paths";
import { requireReleased } from "@/lib/release";
import { ArrowLeft, Button, parsePalette, Text } from "@/ui";

import { HouseSettingsForm } from "./HouseSettingsForm";

/**
 * House settings (spec 002, AC-4.1; contracts/routes.md `/settings/house`):
 * name, emoji, cover photo and accent palette, for every member who signs in
 * (admins and adults). "Delete house" for admins comes with T017.
 */
export default async function HouseSettingsPage() {
  await requireReleased("houses");
  const { house } = await requireMember();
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
    </main>
  );
}
