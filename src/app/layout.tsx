import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Homi",
};

// Temporary root layout. Language, direction and theme come from the member's
// settings in T009 and T022; until then the app defaults to Hebrew, right-to-left.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
