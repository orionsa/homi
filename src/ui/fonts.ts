import { Noto_Sans, Noto_Sans_Hebrew } from "next/font/google";

/**
 * Noto Sans for Latin letters and Noto Sans Hebrew for Hebrew (research R5).
 * next/font downloads them at build time and serves them from our own site,
 * so the browser never contacts Google (keeps the Content Security Policy
 * strict). Both are variable fonts, so every weight comes from one file.
 */
const latin = Noto_Sans({ subsets: ["latin"], variable: "--font-latin", display: "swap" });
const hebrew = Noto_Sans_Hebrew({
  subsets: ["hebrew"],
  variable: "--font-hebrew",
  display: "swap",
});

/** Classes for <html> that make both fonts available to the stylesheet. */
export const fontVariables = `${latin.variable} ${hebrew.variable}`;
