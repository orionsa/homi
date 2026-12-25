import Link from "next/link";

import { cn } from "../lib/utils";
import { rowLook } from "./row-styles";

export type NotificationRowProps = {
  /** The notification's title, already written in the member's language. */
  title: string;
  /** Its text, already written. */
  body: string;
  /** When it happened, already formatted: "17/12/2026 · 09:30". */
  when: string;
  /** Not read yet: a dot at the start, the title in bold, and `unreadLabel` for screen readers. */
  unread: boolean;
  /** Said by screen readers on an unread row, already translated: "Unread". */
  unreadLabel: string;
  /** Where it opens. */
  href: string;
};

/**
 * One notification in the list (spec 008, AC-2.3, AC-2.4): its title, its
 * text and when it happened; an unread one has a dot at the start and a bold
 * title. The whole row is one link at least 44 px tall. Laid out with start
 * and end only, so it mirrors in Hebrew.
 */
export function NotificationRow({
  title,
  body,
  when,
  unread,
  unreadLabel,
  href,
}: NotificationRowProps) {
  return (
    <Link
      href={href}
      data-testid="notification-row"
      data-unread={unread ? "true" : "false"}
      className={cn(
        "flex min-h-11 items-start gap-3 rounded-md px-1 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        rowLook,
      )}
    >
      <span className="mt-2 flex size-2.5 shrink-0 items-center justify-center">
        {unread ? <span aria-hidden="true" className="size-2.5 rounded-full bg-info" /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-body text-foreground", unread && "font-bold")}>
          {unread ? <span className="sr-only">{`${unreadLabel}: `}</span> : null}
          {title}
        </span>
        <span className="text-body text-foreground">{body}</span>
        <span className="text-caption text-muted-foreground">{when}</span>
      </span>
    </Link>
  );
}
