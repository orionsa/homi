import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { isProduction, parseEnv } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";
import { Button, Text } from "@/ui";

import { LanguageSwitch } from "../../language/LanguageSwitch";
import { signInWithGoogle } from "./actions";
import { PasswordForm } from "./PasswordForm";

/** Whether the Supabase project has Google sign-in switched on (its public settings). */
async function googleConfigured(supabaseUrl: string, anonKey: string): Promise<boolean> {
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      next: { revalidate: 300 },
    });
    if (!response.ok) return false;
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}

/**
 * The sign-in screen (contracts/routes.md; AC-1.6, AC-1.7). Production offers
 * only "Continue with Google". Local and preview add the test users' email
 * and password form, and show Google too where it's set up.
 */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);
  const env = parseEnv(process.env);
  const production = isProduction(env);
  const showGoogle =
    production ||
    (await googleConfigured(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
  const t = await getTranslations("signIn");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
      <LanguageSwitch page="sign-in" next={next} />
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text variant="title">{t("title")}</Text>
      {params.error === "google" ? (
        <div role="alert">
          <Text tone="danger">{t("googleFailed")}</Text>
        </div>
      ) : null}
      {showGoogle ? (
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant={production ? "primary" : "secondary"} fullWidth>
            {t("google")}
          </Button>
        </form>
      ) : null}
      {production ? null : <PasswordForm next={next} />}
      {/* Signing in is agreeing to the terms (spec 004, AC-5.3). */}
      <Text variant="caption" tone="muted">
        {t.rich("agree", {
          terms: (text) => (
            <Link href="/terms" className="underline">
              {text}
            </Link>
          ),
          privacy: (text) => (
            <Link href="/privacy" className="underline">
              {text}
            </Link>
          ),
        })}
      </Text>
    </main>
  );
}
