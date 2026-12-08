import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { getMembership, requireUser } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { listRestorableHouses, mayCreateHouse } from "@/modules/identity";
import { Button, Card, Link2, Plus, Text, UserText } from "@/ui";

import { SignOutButton } from "../SignOutButton";
import { RestoreHouse } from "./RestoreHouse";

/**
 * For someone signed in who isn't an active member of any house, including a
 * removed or deleted member. It's the only screen they can reach (members-only
 * pages send them here).
 *
 * - Spec 001 (AC-1.8), and in production while the `houses` switch is off
 *   (FR-027): "You're not part of a house yet" and sign out.
 * - Spec 002 (AC-1.1, AC-1.10, AC-2.7): "Create a house" for people on the
 *   allowlist, and how to join one (open the link, or paste it at /join).
 *   AC-5.3: "Restore ‹house›" for each house they may restore.
 *   Hebrew, as everything before a house is.
 */
export default async function NoHousePage() {
  const user = await requireUser();
  if (await getMembership()) redirect("/");
  const t = await getTranslations("noHouse");

  if (!(await isReleased("houses"))) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
        <Text variant="display" tone="accent">
          Homi
        </Text>
        <Text variant="title">{t("title")}</Text>
        <SignedInAs email={user.email} label={t("signedInAs")} />
        <SignOutButton />
      </main>
    );
  }

  const [mayCreate, restorable] = await withUserTransaction(user, async (tx) => [
    await mayCreateHouse(tx),
    await listRestorableHouses(tx),
  ]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text variant="title" as="h1">
        {t("welcome")}
      </Text>
      {restorable.map((house) => (
        <Card as="section" key={house.id}>
          <div className="flex flex-col gap-3">
            <Text variant="subtitle" as="h2">
              {house.emoji ? `${house.emoji} ` : ""}
              <UserText>{house.name}</UserText>
            </Text>
            <Text tone="muted">{t("restoreText")}</Text>
            <RestoreHouse houseId={house.id} houseName={house.name} />
          </div>
        </Card>
      ))}
      {mayCreate ? (
        <Card as="section">
          <div className="flex flex-col gap-3">
            <Text variant="subtitle" as="h2">
              {t("createTitle")}
            </Text>
            <Text tone="muted">{t("createText")}</Text>
            <Button href="/new-house" icon={Plus} fullWidth>
              {t("createButton")}
            </Button>
          </div>
        </Card>
      ) : null}
      <Card as="section">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2">
            {t("joinTitle")}
          </Text>
          <Text tone="muted">{t("joinText")}</Text>
          <Button href="/join" icon={Link2} variant={mayCreate ? "secondary" : "primary"} fullWidth>
            {t("joinButton")}
          </Button>
        </div>
      </Card>
      <SignedInAs email={user.email} label={t("signedInAs")} />
      <SignOutButton />
    </main>
  );
}

function SignedInAs({ email, label }: { email: string | null | undefined; label: string }) {
  if (!email) return null;
  return (
    <Text tone="muted">
      {label} <bdi dir="ltr">{email}</bdi>
    </Text>
  );
}
