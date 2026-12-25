import type { ReactNode } from "react";

import { cn } from "../lib/utils";
import { HomiLogo } from "./HomiLogo";

export type CenteredCardProps = {
  children: ReactNode;
  /** The logo at the top of the card on computers (default). Off where the screen shows its own. */
  logo?: boolean;
  /** The page's main landmark (default); the gallery shows it inside its own. */
  as?: "main" | "div";
  /** "form" (default): at most 480 px. "reading": at most 672 px, for long text such as the terms. */
  width?: "form" | "reading";
};

/**
 * Visitors' screens and guided setup (spec 006, AC-2.6; research R7): one
 * column at every width. From 1024 px it's centred on the screen, at most
 * 480 px wide (672 px for long reading), on a card with the logo, so it looks intentional rather than
 * empty. On phones it's the plain column it always was.
 */
export function CenteredCard({
  children,
  logo = true,
  as: Element = "main",
  width = "form",
}: CenteredCardProps) {
  return (
    <Element
      id={Element === "main" ? "main" : undefined}
      className={cn(
        "flex w-full flex-col items-center justify-center p-4 lg:bg-muted lg:py-12 look:lg:bg-background",
        Element === "main" && "min-h-dvh",
      )}
    >
      <div
        data-testid="centered-card"
        className={cn(
          "flex w-full min-w-0 flex-col gap-6 lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-8 lg:shadow-sm look:lg:border-transparent look:lg:shadow-none",
          width === "form" ? "max-w-[30rem]" : "max-w-[42rem]",
        )}
      >
        {logo ? (
          <div className="hidden lg:block">
            <HomiLogo />
          </div>
        ) : null}
        {children}
      </div>
    </Element>
  );
}
