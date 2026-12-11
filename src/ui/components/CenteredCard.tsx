import type { ReactNode } from "react";

import { cn } from "../lib/utils";
import { HomiLogo } from "./HomiLogo";

export type CenteredCardProps = {
  children: ReactNode;
  /** The logo at the top of the card on computers (default). Off where the screen shows its own. */
  logo?: boolean;
  /** The page's main landmark (default); the gallery shows it inside its own. */
  as?: "main" | "div";
};

/**
 * Visitors' screens and guided setup (spec 006, AC-2.6; research R7): one
 * column at every width. From 1024 px it's centred on the screen, at most
 * 480 px wide, on a card with the logo, so it looks intentional rather than
 * empty. On phones it's the plain column it always was.
 */
export function CenteredCard({ children, logo = true, as: Element = "main" }: CenteredCardProps) {
  return (
    <Element
      id={Element === "main" ? "main" : undefined}
      className={cn(
        "flex w-full flex-col items-center p-4 lg:justify-center lg:bg-muted lg:py-12",
        Element === "main" && "min-h-dvh",
      )}
    >
      <div
        data-testid="centered-card"
        className="flex w-full max-w-[30rem] min-w-0 flex-col gap-6 lg:rounded-xl lg:border lg:border-border lg:bg-card lg:p-8 lg:shadow-sm"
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
