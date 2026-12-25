import { NextResponse, type NextRequest } from "next/server";

import { CURRENT_DESIGN, DESIGN_COOKIE } from "@/lib/design-cookie";
import { isProduction, parseEnv } from "@/lib/env";
import { GALLERY_PATH, galleryPreview } from "@/lib/gallery-preview";

/**
 * The gallery's "Show today's design on this preview" and "Show the new look"
 * (spec 012, contracts/look.md): `?show=current` sets the design cookie,
 * anything else clears it, and both go back to the gallery in the same
 * language and mode. The cookie lasts
 * until the browser closes. "Page not found" in production, here and in the
 * request proxy, like every developer address.
 */
export function GET(request: NextRequest) {
  if (isProduction(process.env)) return new NextResponse(null, { status: 404 });
  // Only values the gallery knows go into the address.
  const { locale, theme } = galleryPreview(`${GALLERY_PATH}${request.nextUrl.search}`, false);
  const back = new URLSearchParams({ ...(locale && { lang: locale }), ...(theme && { theme }) });
  const response = new NextResponse(null, {
    status: 303,
    // Without a host, so it also works from a phone on the same network.
    headers: { Location: `${GALLERY_PATH}${back.size > 0 ? `?${back}` : ""}` },
  });
  if (request.nextUrl.searchParams.get("show") === CURRENT_DESIGN) {
    response.cookies.set(DESIGN_COOKIE, CURRENT_DESIGN, {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: parseEnv(process.env).appUrl.startsWith("https:"),
    });
  } else {
    response.cookies.delete(DESIGN_COOKIE);
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}
