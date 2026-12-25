import { headers } from "next/headers";
import { z } from "zod";

import { isProduction } from "@/lib/env";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { locales, type Locale } from "@/i18n/locale";
// The plain lists, not "@/ui": that also loads the fonts and components,
// which this server-side helper (and its unit test) doesn't need.
import { looks, type LookId } from "@/ui/looks";
import { palettes, type PaletteId } from "@/ui/palettes";
import { themes, type Theme } from "@/ui/theme";

/**
 * The component gallery's switches (spec 001, T034, decision #47).
 *
 * The gallery at /dev/ui shows every component in any language, theme and
 * look (spec 012), or in today's design and any accent palette, whoever is
 * looking and whether or not they are signed in. Its switches are plain links
 * in the address:
 *
 *   /dev/ui?lang=en&theme=dark&look=night
 *   /dev/ui?lang=en&theme=dark&look=current&palette=rose
 *
 * `palette` counts only for today's design. The language, theme and design are
 * set on <html> by the root layout and the language's texts are chosen in
 * src/i18n/request.ts, so both ask here first. Only the gallery's own address counts, and never in production
 * (where the gallery doesn't exist). Unknown values are ignored.
 */

export const GALLERY_PATH = "/dev/ui";

/** The gallery's designs: a look, or "current" for today's. */
export const galleryLooks = [...looks, "current"] as const;

export type GalleryPreview = {
  locale?: Locale;
  theme?: Theme;
  look?: LookId | "current";
  palette?: PaletteId;
};

/** One switch: a known value, or nothing (missing, misspelt, repeated). */
const choice = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values).optional().catch(undefined);

const previewSchema = z.object({
  lang: choice(locales),
  theme: choice(themes),
  look: choice(galleryLooks),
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
  const { lang, theme, look, palette } = previewSchema.parse({
    lang: url.searchParams.get("lang") ?? undefined,
    theme: url.searchParams.get("theme") ?? undefined,
    look: url.searchParams.get("look") ?? undefined,
    palette: url.searchParams.get("palette") ?? undefined,
  });
  return { locale: lang, theme, look, palette };
}

/** What this request's address asks the gallery for (empty on every other page). */
export async function currentGalleryPreview(): Promise<GalleryPreview> {
  return galleryPreview((await headers()).get(REQUEST_PATH_HEADER), isProduction(process.env));
}
