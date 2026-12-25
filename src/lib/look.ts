import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { getMembership } from "@/lib/auth";
import { CURRENT_DESIGN, DESIGN_COOKIE } from "@/lib/design-cookie";
import { isProduction } from "@/lib/env";
import { currentGalleryPreview, type GalleryPreview } from "@/lib/gallery-preview";
import { log } from "@/lib/log";
import { isReleased } from "@/lib/release";
// The plain lists, not "@/ui": that also loads the fonts and components.
import { defaultLook, type Design } from "@/ui/looks";
import { parsePalette } from "@/ui/palettes";

/**
 * Which design a page is drawn in (spec 012; contracts/look.md "Which design
 * shows"; research R2). The one place that reads the `look` switch: pages ask
 * getDesign(), browser components useDesign().
 */

export type DesignRequest = {
  production: boolean;
  /** What the component gallery's address asks for; empty on every other page. */
  preview: Pick<GalleryPreview, "look" | "palette">;
  /** The design cookie's value, if it was sent. */
  cookie: string | undefined;
  /** The `look` release switch, as isReleased answers it. */
  released: boolean;
  /** The house's accent palette, as stored; nothing without a house. */
  palette: string | undefined;
};

/** The first rule that fits wins (contracts/look.md, the table). */
export function designFor(request: DesignRequest): Design {
  const { production, preview, cookie, released, palette } = request;
  const current: Design = {
    kind: "current",
    palette: parsePalette((production ? undefined : preview.palette) ?? palette),
  };
  if (!production) {
    if (preview.look === "current") return current;
    if (preview.look) return { kind: "look", look: preview.look };
    if (cookie === CURRENT_DESIGN) return current;
  }
  if (!released) return current;
  // Every house is on Ocean until houses can choose (T013).
  return { kind: "look", look: defaultLook };
}

/**
 * The switch's answer and the house's palette. They come from one read
 * (src/lib/auth.ts), so they fail together: then the design is today's, in the
 * default colour, and asking for it never fails a page by itself.
 */
async function readHouse(): Promise<Pick<DesignRequest, "released" | "palette">> {
  try {
    return {
      released: await isReleased("look"),
      palette: (await getMembership())?.house.accentPalette,
    };
  } catch (error) {
    log.error("The look switch and the house couldn't be read; using today's design.", { error });
    return { released: false, palette: undefined };
  }
}

/** This request's design. The switch and the house come from what every page already reads. */
export const getDesign = cache(async (): Promise<Design> => {
  const production = isProduction(process.env);
  return designFor({
    production,
    preview: await currentGalleryPreview(),
    cookie: production ? undefined : (await cookies()).get(DESIGN_COOKIE)?.value,
    ...(await readHouse()),
  });
});
