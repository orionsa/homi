import { NextResponse, type NextRequest } from "next/server";

import { VISITOR_LANGUAGE_COOKIE, VISITOR_LANGUAGE_MAX_AGE } from "@/i18n/visitor-language";
import { parseEnv } from "@/lib/env";

import { chooseLanguageSchema, pageAddress } from "./address";

/**
 * The language switch before sign-in (spec 004, AC-4.1): remembers the
 * visitor's choice in a cookie and reloads the page they were on in it.
 */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const parsed = chooseLanguageSchema.safeParse({
    to: params.get("to"),
    page: params.get("page") ?? undefined,
    next: params.get("next") ?? undefined,
  });
  if (!parsed.success) return NextResponse.redirect(new URL("/", request.url));
  const response = NextResponse.redirect(
    new URL(pageAddress(parsed.data.page, parsed.data.next), request.url),
  );
  response.cookies.set(VISITOR_LANGUAGE_COOKIE, parsed.data.to, {
    path: "/",
    maxAge: VISITOR_LANGUAGE_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    // Secure wherever the app is served over https (everywhere but locally).
    secure: parseEnv(process.env).appUrl.startsWith("https:"),
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
