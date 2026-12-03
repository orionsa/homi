import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { Text } from "@/ui";

import { DraftForm } from "./DraftForm";

/**
 * A form for checking the expired-session flow (spec edge case "expired
 * session"; T018/T019): type something, let the session end, press Save.
 * You're warned before leaving, signed in again, and brought back here.
 * Local and test only.
 */
export default async function SessionExpiryPage() {
  if (isProduction(process.env)) notFound();
  await requireUser();
  const t = await getTranslations("devSessionExpiry");
  return (
    <main className="flex flex-col gap-4 p-4">
      <Text variant="title" as="h1">
        {t("title")}
      </Text>
      <DraftForm />
    </main>
  );
}
