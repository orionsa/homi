import { getTranslations } from "next-intl/server";

import { locales, type Locale } from "@/i18n/locale";
import { GALLERY_PATH } from "@/lib/gallery-preview";
import { Button, palettes, Text, themes, type PaletteId, type Theme } from "@/ui";

type Current = { locale: Locale; theme: Theme; palette: PaletteId };

/**
 * The gallery's language, theme and palette switches (decision #47). Each is
 * a small form that loads the gallery again with its choice in the address
 * (/dev/ui?lang=en&theme=dark&palette=rose), keeping the other two. A full
 * page load, not an in-app move, because the root layout puts all three on
 * <html> and only draws it once. The current choice is the primary button,
 * and the group's caption names it for screen readers too.
 */
export async function GallerySwitches({ current }: { current: Current }) {
  const t = await getTranslations("gallery.switches");
  const profile = await getTranslations("profile");

  const languageName = (locale: Locale) => profile(`languages.${locale}`);
  const themeName = (theme: Theme) => profile(`themes.${theme}`);
  const paletteName = (palette: PaletteId) => t(`palettes.${palette}`);

  return (
    <div className="flex flex-col gap-4">
      <SwitchGroup
        legend={t("language", { current: languageName(current.locale) })}
        param="lang"
        options={locales.map((locale) => ({ value: locale, label: languageName(locale) }))}
        selected={current.locale}
        keep={{ theme: current.theme, palette: current.palette }}
      />
      <SwitchGroup
        legend={t("theme", { current: themeName(current.theme) })}
        param="theme"
        options={themes.map((theme) => ({ value: theme, label: themeName(theme) }))}
        selected={current.theme}
        keep={{ lang: current.locale, palette: current.palette }}
      />
      <SwitchGroup
        legend={t("palette", { current: paletteName(current.palette) })}
        param="palette"
        options={palettes.map((palette) => ({ value: palette, label: paletteName(palette) }))}
        selected={current.palette}
        keep={{ lang: current.locale, theme: current.theme }}
      />
    </div>
  );
}

function SwitchGroup({
  legend,
  param,
  options,
  selected,
  keep,
}: {
  legend: string;
  /** The address parameter this group sets. */
  param: "lang" | "theme" | "palette";
  options: { value: string; label: string }[];
  selected: string;
  /** The other two parameters, sent along unchanged. */
  keep: Record<string, string>;
}) {
  return (
    <form method="get" action={GALLERY_PATH}>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2">
          <Text as="span" variant="label">
            {legend}
          </Text>
        </legend>
        {Object.entries(keep).map(([name, value]) => (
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
              variant={option.value === selected ? "primary" : "secondary"}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
