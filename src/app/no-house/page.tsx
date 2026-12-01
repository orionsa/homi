import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { getCurrentMember } from "@/modules/identity";
import { Text } from "@/ui";

import { SignOutButton } from "../SignOutButton";

/**
 * For someone signed in who isn't an active member of any house (AC-1.8),
 * including a removed or deleted member. It's the only screen they can reach
 * (members-only pages send them here). Creating and joining houses comes in
 * spec 002.
 */
export default async function NoHousePage() {
  const user = await requireUser();
  if (await withUserTransaction(user, getCurrentMember)) redirect("/");
  const t = await getTranslations("noHouse");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text variant="title">{t("title")}</Text>
      {user.email ? (
        <Text tone="muted">
          {t("signedInAs")} <bdi dir="ltr">{user.email}</bdi>
        </Text>
      ) : null}
      <SignOutButton />
    </main>
  );
}
