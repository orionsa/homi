import { NextResponse, type NextRequest } from "next/server";

import { CURRENT_DESIGN, DESIGN_COOKIE } from "@/lib/design-cookie";
import { isProduction, parseEnv } from "@/lib/env";
import { GALLERY_PATH } from "@/lib/gallery-preview";

/**
 * The gallery's "Show today's design on this preview" and "Show the new look"
 * (spec 012, contracts/look.md): `?show=current` sets the design cookie,
 * anything else clears it, and both go back to the gallery. The cookie lasts
 * until the browser closes. "Page not found" in production, here and in the
 * request proxy, like every developer address.
 */
export function GET(request: NextRequest) {
  if (isProduction(process.env)) return new NextResponse(null, { status: 404 });
  const response = NextResponse.redirect(new URL(GALLERY_PATH, request.url));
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
