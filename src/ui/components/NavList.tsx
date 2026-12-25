"use client";

import { LogOut } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { createContext, useContext, useState, type MouseEvent, type ReactNode } from "react";

import { navIcons, Spinner, type NavIcon } from "../icons";
import { cn } from "../lib/utils";
import { HomiLogo } from "./HomiLogo";
import { UserText } from "./UserText";

export type NavListItem = {
  id: string;
  /** Its name, in the member's language. */
  label: string;
  icon: NavIcon;
  href: string;
  /** "parts" are the parts of the app; "house" the house's items, after a divider. */
  group: "parts" | "house";
  /** The screen being shown is in this part. */
  current: boolean;
  /** "large" for the parts used most, in the new look only (spec 012, AC-5.1). */
  size?: "large" | "small";
  /**
   * A number shown at the end, such as tasks waiting for the person's answer
   * (spec 007, AC-2.2), with what it counts for screen readers ("2 waiting
   * for your answer"). Nothing is shown at 0.
   */
  count?: { value: number; label: string };
};

export type NavListProps = {
  /** The landmark's name for screen readers, for example "Main navigation". */
  label: string;
  items: NavListItem[];
  houseName: string;
  houseEmoji?: string | null;
  /** Sign-out, drawn last: a form posting to `action`. */
  signOut: { label: string; action: string };
  /** Drawn under the house's name, in the sidebar: the "+" button. */
  quickAdd?: ReactNode;
  /** Drawn at the end of the logo's row, in the sidebar: the notification bell (spec 008). */
  bell?: ReactNode;
};

/**
 * What the drawer tells the list inside it (NavDrawer.tsx): close after a
 * choice. `stay` is true when the chosen item is the screen already shown.
 */
export type NavChoiceHandler = (choice: { stay: boolean }) => void;
export const NavChoiceContext = createContext<NavChoiceHandler | null>(null);

const itemClass =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-body text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring look:rounded-full look:px-4 [&_svg]:size-5 [&_svg]:shrink-0";
const largeClass = "look:min-h-14 look:text-subtitle look:[&_svg]:size-6";
const currentClass =
  "bg-accent font-bold text-accent-foreground hover:bg-accent look:bg-hero-foreground look:text-hero look:hover:bg-hero-foreground";

/**
 * The app's navigation (spec 006, AC-1.2, AC-2.1; contracts/navigation.md):
 * the logo and the house, the parts of the app, the house's items, then
 * sign-out. Used inside the drawer on phones and the sidebar on computers.
 *
 * In the new look it sits on the look's own colour (`on-hero`), with Today,
 * Tasks, Money and Shopping large and space in place of the dividers.
 *
 * The current item is marked with the accent colour and `aria-current`. A
 * tapped item is marked at once, before its screen arrives, and shows a
 * spinner while it loads (AC-3.1; research R10).
 */
export function NavList({
  label,
  items,
  houseName,
  houseEmoji,
  signOut,
  quickAdd,
  bell,
}: NavListProps) {
  const onChoice = useContext(NavChoiceContext);
  const currentId = items.find((item) => item.current)?.id;
  // The item tapped while `currentId` was current; forgotten once the screen changes.
  const [tapped, setTapped] = useState<{ id: string; from: string | undefined } | null>(null);
  // Once the current screen changes (the tapped one arrived, or Back went
  // elsewhere), the tap is forgotten, so a later return to `from` doesn't
  // mark the old tap again. Reset while rendering, React's pattern for state
  // that follows a prop.
  const [seenCurrent, setSeenCurrent] = useState(currentId);
  if (seenCurrent !== currentId) {
    setSeenCurrent(currentId);
    setTapped(null);
  }
  const shownCurrent = tapped && tapped.from === currentId ? tapped.id : currentId;

  function choose(event: MouseEvent<HTMLAnchorElement>, item: NavListItem) {
    // A new tab or window: nothing changes here.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    if (item.id === currentId && onChoice) {
      // Already there: just close the drawer.
      event.preventDefault();
      onChoice({ stay: true });
      return;
    }
    setTapped({ id: item.id, from: currentId });
    onChoice?.({ stay: false });
  }

  const group = (name: NavListItem["group"]) => items.filter((item) => item.group === name);
  const list = (groupItems: NavListItem[]) => (
    <ul className="flex flex-col gap-1">
      {groupItems.map((item) => {
        const Icon = navIcons[item.icon];
        const current = item.id === shownCurrent;
        return (
          <li key={item.id}>
            <Link
              href={item.href}
              // In the drawer the screen replaces the drawer's own history
              // entry, so "back" afterwards goes to the screen before.
              replace={onChoice !== null}
              aria-current={current ? "page" : undefined}
              data-nav-item={item.id}
              className={cn(
                itemClass,
                item.size === "large" && largeClass,
                current && currentClass,
              )}
              onClick={(event) => choose(event, item)}
            >
              <Icon aria-hidden="true" focusable="false" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.count && item.count.value > 0 ? (
                <span
                  data-testid="nav-count"
                  className="min-w-6 shrink-0 rounded-full bg-info px-1.5 text-center text-caption font-bold text-info-foreground look:bg-bright look:text-bright-foreground"
                >
                  <span aria-hidden="true">{item.count.value}</span>
                  <span className="sr-only">{item.count.label}</span>
                </span>
              ) : null}
              <PendingMark />
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav aria-label={label} className="flex flex-col gap-4 p-3">
      <div className="flex flex-col gap-2 px-3 pt-1">
        {bell ? (
          <div className="flex items-center justify-between gap-2">
            <HomiLogo />
            {bell}
          </div>
        ) : (
          <HomiLogo />
        )}
        <div className="flex min-w-0 items-center gap-2" data-testid="nav-house">
          {houseEmoji ? <span aria-hidden="true">{houseEmoji}</span> : null}
          <span className="min-w-0 truncate text-body text-muted-foreground">
            <UserText truncate>{houseName}</UserText>
          </span>
        </div>
      </div>
      {quickAdd ? <div className="px-1">{quickAdd}</div> : null}
      {list(group("parts"))}
      <hr className="border-border look:border-transparent" />
      {list(group("house"))}
      <hr className="border-border look:border-transparent" />
      <form method="post" action={signOut.action}>
        <button type="submit" className={itemClass}>
          <LogOut aria-hidden="true" focusable="false" className="rtl:-scale-x-100" />
          <span className="flex-1 text-start">{signOut.label}</span>
        </button>
      </form>
    </nav>
  );
}

/** A spinner at the end of a tapped item while its screen loads. */
function PendingMark() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span data-testid="nav-pending" className="shrink-0">
      <Spinner />
    </span>
  ) : null;
}
