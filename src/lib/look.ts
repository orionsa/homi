import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { getMembership, getSession } from "@/lib/auth";
import { withVisitorTransaction } from "@/lib/db/transaction";
import { CURRENT_DESIGN, DESIGN_COOKIE } from "@/lib/design-cookie";
import { isProduction } from "@/lib/env";
import { currentGalleryPreview, type GalleryPreview } from "@/lib/gallery-preview";
import { log } from "@/lib/log";
import { isReleased } from "@/lib/release";
import { readReleaseSwitch } from "@/lib/release-switches";
// The plain lists, not "@/ui": that also loads the fonts and components.
import { parseLook, type Design } from "@/ui/looks";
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
  /** The `look` release switch: always on outside production. */
  released: boolean;
  /** The house's accent palette, as stored; nothing without a house. */
  palette: string | undefined;
  /** The house's look, as stored; nothing without a house. */
  look: string | undefined;
};

/** The first rule that fits wins (contracts/look.md, the table). */
export function designFor(request: DesignRequest): Design {
  const { production, preview, cookie, released, palette, look } = request;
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
  // Without a house, or with a value Homi doesn't know: Ocean.
  return { kind: "look", look: parseLook(look) };
}

/**
 * Whether the new look is on for this person. Signed in, the answer comes with
 * what every page already reads (src/lib/auth.ts). A signed-out visitor has no
 * such read, so in production this one switch is read for them, in a visitor
 * transaction (AC-6.2; research R4). getDesign() runs once per request, so
 * that read does too.
 */
async function lookIsReleased(production: boolean): Promise<boolean> {
  if (production && !(await getSession())) {
    return withVisitorTransaction((tx) => readReleaseSwitch(tx, "look"));
  }
  return isReleased("look");
}

/**
 * The switch's answer and the house's colours. If they can't be read, the
 * design is today's, in the default colour, and asking for it never fails a
 * page by itself.
 */
async function readHouse(
  production: boolean,
): Promise<Pick<DesignRequest, "released" | "palette" | "look">> {
  try {
    const released = await lookIsReleased(production);
    const house = (await getMembership())?.house;
    return { released, palette: house?.accentPalette, look: house?.look };
  } catch (error) {
    log.error("The look switch and the house couldn't be read; using today's design.", { error });
    return { released: false, palette: undefined, look: undefined };
  }
}

/** This request's design, worked out once. */
export const getDesign = cache(async (): Promise<Design> => {
  const production = isProduction(process.env);
  return designFor({
    production,
    preview: await currentGalleryPreview(),
    cookie: production ? undefined : (await cookies()).get(DESIGN_COOKIE)?.value,
    ...(await readHouse(production)),
  });
});
