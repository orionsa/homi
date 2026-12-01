import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { Text } from "@/ui";

// Home, for signed-in members only. Replaced by the placeholder home screen
// (house, member, avatar, links) in T021.
export default async function HomePage() {
  await requireMember();
  const t = await getTranslations("home");
  return (
    <main className="flex flex-col gap-4 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text tone="muted">{t("tagline")}</Text>
    </main>
  );
}
