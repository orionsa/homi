"use client";

import { createContext, useContext, type ReactNode } from "react";

import { ArrowLeft, Menu } from "../icons";
import { cn } from "../lib/utils";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { Text } from "./Text";

type MenuOpener = {
  label: string;
  onOpen: () => void;
  /** Drawn at the end of every TopBar under 1024 px: the notification bell (spec 008, AC-2.2). */
  end?: ReactNode;
};
const MenuContext = createContext<MenuOpener | null>(null);

/**
 * Gives every TopBar inside it a menu button (spec 006, AC-1.1): the app's
 * frame wraps its screens in it, with what opening the menu does.
 */
export function NavMenuProvider({
  label,
  onOpen,
  end,
  children,
}: MenuOpener & { children: ReactNode }) {
  return <MenuContext.Provider value={{ label, onOpen, end }}>{children}</MenuContext.Provider>;
}

export type TopBarProps = {
  /** The screen's title: also its main heading. */
  title: string;
  /** On a screen inside a part of the app: "Back" to the screen above, in place of the menu. */
  back?: { href: string; label: string };
  /** Stays at the top while the screen scrolls (default). The gallery turns it off. */
  sticky?: boolean;
  /** The title is text a person typed (a bill's or tag's name): it keeps its own direction. */
  userText?: boolean;
};

/** The new look: the menu button and "Back" are filled, like the bell. */
const roundLook = "look:*:bg-card look:*:hover:bg-muted";

/**
 * The bar at the top of every framed screen (spec 006, AC-1.1, AC-1.8,
 * AC-2.1): the menu button (under 1024 px, inside a NavMenuProvider) or
 * "Back", then the screen's title, cut with "…" rather than wrapping, then
 * the provider's `end` (the notification bell). From 1024 px the sidebar is
 * always there, with its own bell, so there's no menu button and no `end`.
 */
export function TopBar({ title, back, sticky = true, userText = false }: TopBarProps) {
  const menu = useContext(MenuContext);
  return (
    <header
      className={
        (sticky ? "sticky top-0 z-20 " : "") +
        "flex min-h-14 min-w-0 items-center gap-1 border-b border-border bg-background px-2 lg:px-6 look:min-h-16 look:border-transparent look:px-3 look:lg:px-6"
      }
    >
      {back ? (
        <span className={cn("shrink-0", roundLook)}>
          <Button href={back.href} variant="ghost" size="sm" icon={ArrowLeft}>
            {back.label}
          </Button>
        </span>
      ) : menu ? (
        <span className={cn("shrink-0 lg:hidden", roundLook)}>
          <IconButton icon={Menu} label={menu.label} onClick={menu.onOpen} />
        </span>
      ) : null}
      <div className="min-w-0 flex-1 px-2">
        <Text variant="subtitle" as="h1" truncate userText={userText}>
          {title}
        </Text>
      </div>
      {menu?.end ? <span className="shrink-0 lg:hidden">{menu.end}</span> : null}
    </header>
  );
}
