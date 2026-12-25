"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import {
  NavDrawer,
  NavList,
  NavMenuProvider,
  NotificationBell,
  QuickAddButton,
  SideNav,
  type NavListItem,
  type QuickAddKind,
} from "@/ui";

import { registerWorker, unsubscribe } from "@/lib/notifications/browser";

import { markReadAction } from "./notifications/actions";
import { NotificationsLive } from "./notifications/NotificationsLive";
import { currentEntryId, onQuickAddScreen, quickAddHref } from "./navigation";
import { setScreenRefresher } from "./screen-refresh";

export type ShellItem = Omit<NavListItem, "current"> & { matches: string[] };

export type ShellClientProps = {
  items: ShellItem[];
  kinds: QuickAddKind[];
  houseName: string;
  houseEmoji: string | null;
  /** Whether notifications are released (spec 008): then the service worker is registered. */
  notifications: boolean;
  /**
   * The notification bell (spec 008, AC-2.2): the unread count and its name,
   * and whose it is, so it updates live (decision #92); null while not released.
   */
  bell: { count: number; label: string; memberId: string } | null;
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
  notifications,
  bell,
  labels,
  children,
}: ShellClientProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const router = useRouter();

  // Refreshes the screen for "Undo" and says when it's shown (AC-3.2): a
  // refresh inside a transition keeps it pending until the new screen is in.
  const [refreshing, startRefresh] = useTransition();
  const waitingForRefresh = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!refreshing) for (const resolve of waitingForRefresh.current.splice(0)) resolve();
  }, [refreshing]);
  useEffect(() => {
    setScreenRefresher(
      () =>
        new Promise<void>((resolve) => {
          waitingForRefresh.current.push(resolve);
          startRefresh(() => router.refresh());
        }),
    );
    return () => setScreenRefresher(null);
  }, [router]);

  // Spec 008 (research R2): the service worker that shows notifications.
  useEffect(() => {
    if (notifications) void registerWorker();
  }, [notifications]);

  // Spec 008 (AC-6.3): signing out drops this browser's push subscription
  // first; the sign-out route turns the saved device off.
  useEffect(() => {
    if (!notifications) return;
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (new URL(form.action, window.location.href).pathname !== "/sign-out") return;
      event.preventDefault();
      void unsubscribe().finally(() => form.submit());
    };
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, [notifications]);

  // Spec 008 (AC-2.4, AC-2.6): a screen opened from a notification (a phone
  // notification or a row of the list) carries `?n=<id>`. It's marked read,
  // then the address drops `n` and the screen refreshes, so the bell is right.
  const openedFrom = notifications ? new URLSearchParams(search).get("n") : null;
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (!openedFrom || marked.current === openedFrom) return;
    marked.current = openedFrom;
    const rest = new URLSearchParams(search);
    rest.delete("n");
    const address = rest.size > 0 ? `${pathname}?${rest}` : pathname;
    void markReadAction(openedFrom, address)
      .catch(() => null)
      .finally(() => {
        router.replace(address, { scroll: false });
        router.refresh();
      });
  }, [openedFrom, pathname, search, router]);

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
    size: item.size,
    current: item.id === currentId,
    count: item.count,
  }));
  const list = {
    label: labels.navigation,
    items: navItems,
    houseName,
    houseEmoji,
    signOut: { label: labels.signOut, action: "/sign-out" },
  };
  const bellLink = bell ? (
    <NotificationBell href="/notifications" count={bell.count} label={bell.label} />
  ) : null;
  const onQuickAdd = onQuickAddScreen(kinds, pathname);
  // "+" comes back to the screen it was opened from.
  const kindsHere = kinds.map((kind) => ({
    ...kind,
    href: quickAddHref(kind.href, pathname, search),
  }));

  return (
    <NavMenuProvider label={labels.menu} onOpen={() => setDrawerOpen(true)} end={bellLink}>
      <SideNav
        {...list}
        bell={bellLink}
        quickAdd={<QuickAddButton kinds={kindsHere} label={labels.add} variant="labelled" />}
      />
      <div className="min-h-dvh lg:ps-64">{children}</div>
      {bell ? <NotificationsLive memberId={bell.memberId} /> : null}
      {onQuickAdd ? null : (
        <QuickAddButton kinds={kindsHere} label={labels.add} variant="floating" />
      )}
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
