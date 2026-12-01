import { getTranslations } from "next-intl/server";

// Temporary home page: proves the app runs, in the visitor's language and the
// device's light or dark mode, with the accent colour on the app name.
// Replaced by the placeholder home screen in T021, built from shared components.
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <main className="p-4">
      <h1 className="text-display font-semibold text-accent">Homi</h1>
      <p className="text-body text-muted-foreground">{t("tagline")}</p>
    </main>
  );
}
