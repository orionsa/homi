import { Google_Sans, Noto_Sans, Noto_Sans_Hebrew } from "next/font/google";

/**
 * Noto Sans for Latin letters and Noto Sans Hebrew for Hebrew (research R5).
 * next/font downloads them at build time and serves them from our own site,
 * so the browser never contacts Google (keeps the Content Security Policy
 * strict). Both are variable fonts, so every weight comes from one file.
 *
 * Google Sans, for both alphabets, takes their place in the new look (spec
 * 012, research R7). It's the one browsers are told to fetch early. Noto Sans
 * is fetched only by a page that uses it: today's design, until T015.
 */
const latin = Noto_Sans({
  subsets: ["latin"],
  variable: "--font-latin",
  display: "swap",
  preload: false,
});
const hebrew = Noto_Sans_Hebrew({
  subsets: ["hebrew"],
  variable: "--font-hebrew",
  display: "swap",
  preload: false,
});

const look = Google_Sans({
  subsets: ["latin", "hebrew"],
  variable: "--font-look",
  display: "swap",
});

/** Classes for <html> that make the fonts available to the stylesheet. */
export const fontVariables = `${latin.variable} ${hebrew.variable} ${look.variable}`;
