import Link from "next/link";

import { CalendarClock, IconGlyph, ListChecks } from "../icons";
import { cn } from "../lib/utils";
import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { Chip, type ChipTone } from "./Chip";
import { rowIconLook, rowLook } from "./row-styles";
import { UserText } from "./UserText";

export type TaskRowMark = {
  /** The mark's text, already translated: "Overdue", "Declined by Dana", "Waiting for Avi", "Cancelled". */
  label: string;
  /** "warning" for overdue, "info" for waiting, "neutral" for declined and cancelled. */
  tone: ChipTone;
};

export type TaskRowProps = {
  /** The task's title, as typed. */
  title: string;
  /** To-do or appointment: picks the icon. */
  type: "todo" | "appointment";
  /** The type's name, already translated, for screen readers: "To-do", "Appointment". */
  typeLabel: string;
  /** When it's due, already formatted: "Thu 18/12" or "Tue 16/12 · 16:00–16:30". */
  when?: string;
  /**
   * Who has it: their avatar and a chip in their colour with `label` (their first name, or their full name
   * when it clashes; memberLabels, spec 006 AC-4.1). Without one, `openLabel`.
   */
  assignee?: { name: string; label: string; color: MemberColor; photoUrl?: string };
  /** Shown instead of an assignee, already translated: "Open". */
  openLabel: string;
  /** Who it's for, already translated: "For Noam and Yael". */
  forWhom?: string;
  /** The event it belongs to, as typed: a chip of its own. */
  eventName?: string;
  /** Status marks under the title. */
  marks?: readonly TaskRowMark[];
  /** Done tasks are shown faded (AC-5.2 for the calendar, the same here). */
  faded?: boolean;
  /** The task's page. */
  href: string;
};

/**
 * One task in a list (spec 007, AC-4.4; research R6): its title, a to-do or
 * appointment icon, when it's due, who has it (or "Open"), who it's for, its
 * event, and marks such as "Overdue". The whole row is one link at least
 * 44 px tall, named by everything on it. Laid out with start and end only, so
 * it mirrors in Hebrew; typed text keeps its own direction.
 */
export function TaskRow({
  title,
  type,
  typeLabel,
  when,
  assignee,
  openLabel,
  forWhom,
  eventName,
  marks = [],
  faded = false,
  href,
}: TaskRowProps) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 items-start gap-3 rounded-md px-1 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring look:items-center",
        rowLook,
        // Faded, but everything stays readable: the title turns muted and struck
        // through, and only the type icon dims (dimmed initials fail the contrast check).
        faded && "[&_[data-dim]]:opacity-50",
      )}
    >
      <span data-dim className={cn("mt-0.5 shrink-0 text-muted-foreground", rowIconLook)}>
        <IconGlyph icon={type === "appointment" ? CalendarClock : ListChecks} />
        <span className="sr-only">{typeLabel}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          className={cn(
            "max-w-full text-body break-words text-foreground",
            faded && "text-muted-foreground line-through",
          )}
        >
          <UserText>{title}</UserText>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
          {when ? <span>{when}</span> : null}
          {forWhom ? (
            <span className="min-w-0 break-words">
              <UserText>{forWhom}</UserText>
            </span>
          ) : null}
          {eventName ? (
            <Chip tone="neutral" userText>
              {eventName}
            </Chip>
          ) : null}
          {marks.map((mark, index) => (
            <Chip key={`${index}-${mark.label}`} tone={mark.tone}>
              {mark.label}
            </Chip>
          ))}
        </span>
      </span>
      <span className="flex max-w-[40%] shrink-0 items-center gap-1 pt-0.5 look:pt-0">
        {assignee ? (
          <>
            {/* Screen readers hear the label, not the avatar's name again. */}
            <span aria-hidden="true" className="shrink-0">
              <Avatar
                size="sm"
                name={assignee.name}
                color={assignee.color}
                photoUrl={assignee.photoUrl}
              />
            </span>
            <Chip memberColor={assignee.color} userText>
              {assignee.label}
            </Chip>
          </>
        ) : (
          <Chip tone="accent">{openLabel}</Chip>
        )}
      </span>
    </Link>
  );
}
