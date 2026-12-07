import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { getMembership, requireUser } from "@/lib/auth";
import { requireReleased } from "@/lib/release";
import { Button, Text } from "@/ui";

import { PasteLinkForm } from "./PasteLinkForm";

/**
 * "Join a house" (spec 002, AC-2.7; contracts/routes.md `/join`): open the
 * invite link you received, or paste it here. Members go home.
 */
export default async function JoinPage() {
  await requireReleased("houses");
  await requireUser();
  if (await getMembership()) redirect("/");
  const t = await getTranslations("join");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("pasteTitle")}
        </Text>
        <Text tone="muted">{t("pasteText")}</Text>
      </div>
      <PasteLinkForm />
      <Button href="/no-house" variant="ghost" fullWidth>
        {t("back")}
      </Button>
    </main>
  );
}
