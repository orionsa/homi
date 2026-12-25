import Link from "next/link";

import { CalendarDays, IconGlyph } from "../icons";
import { cn } from "../lib/utils";
import { rowIconLook, rowLook } from "./row-styles";
import { UserText } from "./UserText";

export type EventRowProps = {
  /** The event's title, as typed. */
  title: string;
  /** When it is, already formatted: "15/01/2030 · 18:00–19:30", "03/04/2030 – 07/04/2030". */
  when: string;
  /** Its place, as typed. */
  location?: string;
  /** Who takes part, already joined and translated: "Dana, Noam, Grandma (guest)". */
  participants?: string;
  /** The event's page. */
  href: string;
};

/**
 * One event in a list (spec 007, AC-6.5): a calendar icon, its title, when
 * it is, its place and who takes part. An event has no owner and no status
 * (AC-6.7), so nothing here shows one. The whole row is one link at least
 * 44 px tall, named by everything on it; laid out with start and end only,
 * so it mirrors in Hebrew, and typed text keeps its own direction.
 */
export function EventRow({ title, when, location, participants, href }: EventRowProps) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 items-start gap-3 rounded-md px-1 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring look:items-center",
        rowLook,
      )}
    >
      <span className={cn("mt-0.5 shrink-0 text-muted-foreground", rowIconLook)}>
        <IconGlyph icon={CalendarDays} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="max-w-full text-body break-words text-foreground">
          <UserText>{title}</UserText>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
          <span>{when}</span>
          {location ? (
            <span className="min-w-0 break-words">
              <UserText>{location}</UserText>
            </span>
          ) : null}
          {participants ? (
            <span className="min-w-0 break-words">
              <UserText>{participants}</UserText>
            </span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
