import { headers } from "next/headers";
import { z } from "zod";

import { isProduction } from "@/lib/env";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { locales, type Locale } from "@/i18n/locale";
// The plain lists, not "@/ui": that also loads the fonts and components,
// which this server-side helper (and its unit test) doesn't need.
import { palettes, type PaletteId } from "@/ui/palettes";
import { themes, type Theme } from "@/ui/theme";

/**
 * The component gallery's switches (spec 001, T034, decision #47).
 *
 * The gallery at /dev/ui shows every component in any language, theme and
 * accent palette, whoever is looking and whether or not they are signed in.
 * Its switches are plain links in the address:
 *
 *   /dev/ui?lang=en&theme=dark&palette=rose
 *
 * The language, theme and palette are set on <html> by the root layout and
 * the language's texts are chosen in src/i18n/request.ts, so both ask here
 * first. Only the gallery's own address counts, and never in production
 * (where the gallery doesn't exist). Unknown values are ignored.
 */

export const GALLERY_PATH = "/dev/ui";

export type GalleryPreview = {
  locale?: Locale;
  theme?: Theme;
  palette?: PaletteId;
};

/** One switch: a known value, or nothing (missing, misspelt, repeated). */
const choice = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values).optional().catch(undefined);

const previewSchema = z.object({
  lang: choice(locales),
  theme: choice(themes),
  palette: choice(palettes),
});

/**
 * What the gallery's address asks for. `path` is the address being visited,
 * with its query (as the request proxy passes it on, REQUEST_PATH_HEADER).
 */
export function galleryPreview(path: string | null, production: boolean): GalleryPreview {
  if (production || !path) return {};
  const url = new URL(path, "http://gallery.invalid");
  if (url.pathname !== GALLERY_PATH) return {};
  const { lang, theme, palette } = previewSchema.parse({
    lang: url.searchParams.get("lang") ?? undefined,
    theme: url.searchParams.get("theme") ?? undefined,
    palette: url.searchParams.get("palette") ?? undefined,
  });
  return { locale: lang, theme, palette };
}

/** What this request's address asks the gallery for (empty on every other page). */
export async function currentGalleryPreview(): Promise<GalleryPreview> {
  return galleryPreview((await headers()).get(REQUEST_PATH_HEADER), isProduction(process.env));
}
