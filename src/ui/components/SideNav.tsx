import { cn } from "../lib/utils";
import { NavList, type NavListProps } from "./NavList";

export type SideNavProps = NavListProps & {
  /**
   * "fixed" (the app): a column fixed on the start edge, shown from 1024 px.
   * "inline" (the gallery): drawn in place at every width.
   */
  placement?: "fixed" | "inline";
};

/**
 * The sidebar on computers (spec 006, AC-2.1): from 1024 px, a full-height
 * column 256 px wide on the start edge (the right in Hebrew, the left in
 * English), always visible and never over the content. Holds the same list
 * as the drawer, with "+" under the house's name (pass it as `quickAdd`).
 * Below 1024 px it's hidden and the menu button opens the drawer instead.
 */
export function SideNav({ placement = "fixed", ...list }: SideNavProps) {
  return (
    <aside
      data-testid="side-nav"
      className={cn(
        "w-64 flex-col overflow-y-auto border-border bg-card",
        placement === "fixed"
          ? "fixed inset-y-0 start-0 z-30 hidden border-e lg:flex"
          : "flex rounded-lg border",
      )}
    >
      <NavList {...list} />
    </aside>
  );
}
