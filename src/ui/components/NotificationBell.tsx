import Link from "next/link";

import { Bell } from "../icons";
import { cn } from "../lib/utils";

export type NotificationBellProps = {
  /** Where it leads: the notification list. */
  href: string;
  /** How many notifications are unread. */
  count: number;
  /**
   * The link's name for screen readers, with the count in words: "3 unread
   * notifications", or "Notifications" when there are none.
   */
  label: string;
};

/** The badge's text: 1–9, then "9+"; nothing at 0. */
export function bellCount(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/**
 * The notification bell (spec 008, AC-2.2): a link to the notification list
 * with a bell icon and the unread count, 1–9 or "9+", hidden at 0. At least
 * 44 × 44 px. The count sits at the bell's end corner, so it follows the
 * reading direction. Used in the top bar on phones and the sidebar on
 * computers.
 */
export function NotificationBell({ href, count, label }: NotificationBellProps) {
  const shown = bellCount(count);
  return (
    <Link
      href={href}
      data-testid="notification-bell"
      className={cn(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-foreground look:size-12 look:bg-card",
        "hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
      )}
    >
      <Bell aria-hidden="true" focusable="false" className="size-5" />
      {/* The name, in words; the drawn count is for the eye only. */}
      <span className="sr-only">{label}</span>
      {shown ? (
        <span
          aria-hidden="true"
          data-testid="notification-count"
          className="absolute end-0.5 top-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-caption leading-5 font-bold text-danger-foreground"
        >
          {shown}
        </span>
      ) : null}
    </Link>
  );
}
