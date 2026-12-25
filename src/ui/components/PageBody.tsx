import type { ReactNode } from "react";

import { cn } from "../lib/utils";

/**
 * The content area of a framed screen (spec 006, AC-2.2, AC-1.7; research
 * R7): at most 1200 px wide, centred in the space beside the sidebar, under
 * the top bar. Under 1024 px it leaves room at the bottom for the floating
 * "+", so the last row and a form's save button are never under it.
 */
export function PageBody({
  children,
  as: Element = "main",
}: {
  children: ReactNode;
  /** The page's main landmark (default); the gallery shows it inside its own. */
  as?: "main" | "div";
}) {
  return (
    <Element
      id={Element === "main" ? "main" : undefined}
      data-testid="page-body"
      className="mx-auto flex w-full max-w-[75rem] min-w-0 flex-col gap-6 px-4 pt-4 pb-28 lg:px-8 lg:pt-6 lg:pb-10 look:gap-4 look:pt-2 look:lg:gap-6 look:lg:pt-2"
    >
      {children}
    </Element>
  );
}

export type ColumnsProps = {
  main: ReactNode;
  aside: ReactNode;
  /** On phones, show the aside before the main part (default: after). */
  asideFirstOnPhones?: boolean;
};

/**
 * A list and its summary side by side (spec 006, AC-2.3): stacked under
 * 1024 px; from 1024 px the main part takes two thirds and the aside one
 * third, on the end side, both aligned to the top.
 */
export function Columns({ main, aside, asideFirstOnPhones = false }: ColumnsProps) {
  return (
    <div
      data-testid="columns"
      className="flex flex-col gap-6 lg:grid lg:grid-cols-3 lg:items-start look:gap-4 look:lg:gap-6"
    >
      <div
        data-testid="columns-main"
        className="flex min-w-0 flex-col gap-6 lg:col-span-2 look:gap-4 look:lg:gap-6"
      >
        {main}
      </div>
      <div
        data-testid="columns-aside"
        className={cn(
          "flex min-w-0 flex-col gap-6 lg:col-span-1 look:gap-4 look:lg:gap-6",
          asideFirstOnPhones && "order-first lg:order-none",
        )}
      >
        {aside}
      </div>
    </div>
  );
}

/**
 * A form's width (spec 006, AC-2.5): at most 640 px, at the start of the
 * content area, so lines stay readable on a wide screen.
 */
export function FormWidth({ children }: { children: ReactNode }) {
  return (
    <div data-testid="form-width" className="flex w-full max-w-[40rem] min-w-0 flex-col gap-6">
      {children}
    </div>
  );
}
