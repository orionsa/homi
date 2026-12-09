import { getLocale, getTranslations } from "next-intl/server";

import { Button } from "@/ui";

import { type SwitchPage } from "./address";

/**
 * Switches between Hebrew and English before sign-in (spec 004, AC-4.1).
 * Offers the other language, written in that language, so a reader who
 * can't read the current one still finds it. `page` is the page to reload;
 * `next` is sign-in's own `next`, kept.
 */
export async function LanguageSwitch({ page, next }: { page: SwitchPage; next?: string }) {
  const locale = await getLocale();
  const other = locale === "he" ? "en" : "he";
  // Language names are written in their own language in both files.
  const t = await getTranslations("profile.languages");
  return (
    // A plain form (GET /language), not an in-app link: the whole page has to
    // load again in the new language, including what the browser already holds.
    <form method="get" action="/language" className="flex justify-end">
      <input type="hidden" name="to" value={other} />
      <input type="hidden" name="page" value={page} />
      {next && next !== "/" ? <input type="hidden" name="next" value={next} /> : null}
      <Button type="submit" variant="ghost" size="sm">
        <span lang={other}>{t(other)}</span>
      </Button>
    </form>
  );
}
