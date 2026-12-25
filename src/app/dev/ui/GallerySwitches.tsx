import { getTranslations } from "next-intl/server";

import { locales, type Locale } from "@/i18n/locale";
import { CURRENT_DESIGN } from "@/lib/design-cookie";
import { GALLERY_PATH, galleryLooks } from "@/lib/gallery-preview";
import { Button, palettes, Text, themes, type Design, type PaletteId, type Theme } from "@/ui";

type Current = { locale: Locale; theme: Theme; design: Design };

/**
 * The gallery's language, theme and look switches (decision #47, spec 012),
 * and the accent palettes when it shows today's design. Each is a small form
 * that loads the gallery again with its choice in the address
 * (/dev/ui?lang=en&theme=dark&look=night), keeping the others. A full page
 * load, not an in-app move, because the root layout puts them all on <html>
 * and only draws it once. The current choice is the primary button,
 * and the group's caption names it for screen readers too.
 */
export async function GallerySwitches({ current }: { current: Current }) {
  const t = await getTranslations("gallery.switches");
  const profile = await getTranslations("profile");

  const languageName = (locale: Locale) => profile(`languages.${locale}`);
  const themeName = (theme: Theme) => profile(`themes.${theme}`);
  const look = current.design.kind === "look" ? current.design.look : CURRENT_DESIGN;
  const palette = current.design.kind === "current" ? current.design.palette : undefined;
  // The choices so far; each switch sends the others along unchanged.
  const choices: Choices = {
    lang: current.locale,
    theme: current.theme,
    look,
    ...(palette && { palette }),
  };
  const lookName = (id: (typeof galleryLooks)[number]) => t(`looks.${id}`);
  const paletteName = (palette: PaletteId) => t(`palettes.${palette}`);

  return (
    <div className="flex flex-col gap-4">
      <SwitchGroup
        legend={t("language", { current: languageName(current.locale) })}
        param="lang"
        options={locales.map((locale) => ({ value: locale, label: languageName(locale) }))}
        choices={choices}
      />
      <SwitchGroup
        legend={t("theme", { current: themeName(current.theme) })}
        param="theme"
        options={themes.map((theme) => ({ value: theme, label: themeName(theme) }))}
        choices={choices}
      />
      <SwitchGroup
        legend={t("look", { current: lookName(look) })}
        param="look"
        options={galleryLooks.map((id) => ({ value: id, label: lookName(id) }))}
        choices={choices}
      />
      {palette ? (
        <SwitchGroup
          legend={t("palette", { current: paletteName(palette) })}
          param="palette"
          options={palettes.map((id) => ({ value: id, label: paletteName(id) }))}
          choices={choices}
        />
      ) : null}
      {/* For the whole preview, not only this page: sets or clears a cookie. */}
      <form method="get" action={`${GALLERY_PATH}/design`} className="flex flex-wrap gap-2">
        <input type="hidden" name="lang" value={current.locale} />
        <input type="hidden" name="theme" value={current.theme} />
        <Button type="submit" name="show" value={CURRENT_DESIGN} size="sm" variant="secondary" wrap>
          {t("showCurrent")}
        </Button>
        <Button type="submit" name="show" value="look" size="sm" variant="secondary">
          {t("showLook")}
        </Button>
      </form>
    </div>
  );
}

type Choices = { lang: Locale; theme: Theme; look: string; palette?: PaletteId };

function SwitchGroup({
  legend,
  param,
  options,
  choices,
}: {
  legend: string;
  /** The address parameter this group sets. */
  param: keyof Choices;
  options: { value: string; label: string }[];
  /** What's chosen now, in every group. */
  choices: Choices;
}) {
  const others = Object.entries(choices).filter(([name]) => name !== param);
  return (
    <form method="get" action={GALLERY_PATH}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2">
          <Text as="span" variant="label">
            {legend}
          </Text>
        </legend>
        {others.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div className="flex flex-wrap gap-2">
          {options.map((option) => (
            <Button
              key={option.value}
              type="submit"
              name={param}
              value={option.value}
              size="sm"
              variant={option.value === choices[param] ? "primary" : "secondary"}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
