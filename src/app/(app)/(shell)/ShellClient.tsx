"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import {
  NavDrawer,
  NavList,
  NavMenuProvider,
  QuickAddButton,
  SideNav,
  type NavListItem,
  type QuickAddKind,
} from "@/ui";

import { currentEntryId, onQuickAddScreen } from "./navigation";

export type ShellItem = Omit<NavListItem, "current"> & { matches: string[] };

export type ShellClientProps = {
  items: ShellItem[];
  kinds: QuickAddKind[];
  houseName: string;
  houseEmoji: string | null;
  labels: { navigation: string; menu: string; close: string; add: string; signOut: string };
  children: ReactNode;
};

/** The width from which the sidebar replaces the drawer (Tailwind's `lg`). */
const WIDE = "(min-width: 1024px)";

/**
 * The browser part of the frame (spec 006, AC-1.1–AC-1.6, AC-2.1, AC-2.7):
 * marks the current item from the address, opens and closes the drawer, and
 * closes it when the screen becomes wide (a window made wider, a tablet
 * turned), where the sidebar takes over. The screen itself isn't redrawn
 * when the width changes, so nothing typed is lost.
 */
export function ShellClient({
  items,
  kinds,
  houseName,
  houseEmoji,
  labels,
  children,
}: ShellClientProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const onChange = () => {
      if (wide.matches) setDrawerOpen(false);
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  const currentId = currentEntryId(items, pathname);
  const navItems: NavListItem[] = items.map((item) => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
    href: item.href,
    group: item.group,
    current: item.id === currentId,
  }));
  const list = {
    label: labels.navigation,
    items: navItems,
    houseName,
    houseEmoji,
    signOut: { label: labels.signOut, action: "/sign-out" },
  };
  const onQuickAdd = onQuickAddScreen(kinds, pathname);

  return (
    <NavMenuProvider label={labels.menu} onOpen={() => setDrawerOpen(true)}>
      <SideNav
        {...list}
        quickAdd={<QuickAddButton kinds={kinds} label={labels.add} variant="labelled" />}
      />
      <div className="min-h-dvh lg:ps-64">{children}</div>
      {onQuickAdd ? null : <QuickAddButton kinds={kinds} label={labels.add} variant="floating" />}
      <NavDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={labels.menu}
        closeLabel={labels.close}
      >
        <NavList {...list} />
      </NavDrawer>
    </NavMenuProvider>
  );
}
