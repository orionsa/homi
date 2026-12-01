import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { Avatar, Button, Card, isMemberColor, Text } from "@/ui";

import { SignOutButton } from "../SignOutButton";

/**
 * The placeholder home screen (contracts/routes.md "/"; AC-1.2): the app
 * name, the member's house, their name and avatar, and the way to their
 * profile and out. Real home content (Today) comes with later specs.
 */
export default async function HomePage() {
  const { member, house } = await requireMember();
  const t = await getTranslations("home");
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Card>
        <div className="flex min-w-0 items-center gap-3">
          {isMemberColor(member.color) ? (
            <Avatar name={member.displayName} color={member.color} size="lg" />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col">
            <Text variant="subtitle" as="p" truncate>
              {member.displayName}
            </Text>
            <Text tone="muted" truncate>
              {house.name}
            </Text>
          </div>
        </div>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button href="/profile" variant="secondary">
          {t("profile")}
        </Button>
        <SignOutButton />
      </div>
    </main>
  );
}
