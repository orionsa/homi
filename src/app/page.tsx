import { getTranslations } from "next-intl/server";

// Temporary home page: proves the app runs, in the visitor's language.
// Replaced by the placeholder home screen in T021, built from shared components.
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <main>
      <h1>Homi</h1>
      <p>{t("tagline")}</p>
    </main>
  );
}
