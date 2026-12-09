import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { Button, Text } from "@/ui";

import { LanguageSwitch } from "../../language/LanguageSwitch";

/**
 * The public homepage (spec 004, AC-1.1). The proxy shows it at "/" to anyone
 * signed out; signed-in visitors get the app's home there instead. Google
 * needs a public homepage and privacy page before it lets any Google account
 * sign in (docs/product/privacy.md "Public pages").
 */
export default async function WelcomePage() {
  const t = await getTranslations("welcome");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
      <LanguageSwitch page="welcome" />
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text variant="title">{t("tagline")}</Text>
      <Text tone="muted">{t("body")}</Text>
      <Button href="/sign-in" fullWidth>
        {t("signIn")}
      </Button>
      <div className="flex justify-center gap-6">
        <Link href="/privacy" className="underline">
          {t("privacy")}
        </Link>
        <Link href="/terms" className="underline">
          {t("terms")}
        </Link>
      </div>
    </main>
  );
}
