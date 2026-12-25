import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { MemberColor } from "../member-colors";
import { cn } from "../lib/utils";
import { Avatar } from "./Avatar";
import { rowLook } from "./row-styles";
import { UserText } from "./UserText";

export type MemberRowProps = {
  /** The member's full display name: their avatar's initials and name. */
  name: string;
  /**
   * The text next to the avatar: their first name, or their full name when it
   * clashes (memberLabels, spec 006 AC-4.1). Defaults to `name`.
   */
  label?: string;
  color: MemberColor;
  photoUrl?: string;
  /** A second line, for example the member's role. */
  detail?: string;
  /** Where pressing the row goes; without it the row is plain text. */
  href?: string;
};

/**
 * One member in a list (spec 002, T015; the members screen): avatar, label and
 * a detail such as the role, on one line (spec 006, AC-2.4, AC-4.1). The
 * label is cut with "…" before anything else. With `href` the whole row is a
 * link, 44 px tall or more, with an arrow at its end. The avatar is hidden
 * from screen readers because the name is right next to it.
 */
export function MemberRow({ name, label, color, photoUrl, detail, href }: MemberRowProps) {
  const content = (
    <>
      <span aria-hidden="true" className="shrink-0">
        <Avatar name={name} color={color} photoUrl={photoUrl} />
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2 text-start">
        <span className="min-w-0 truncate text-body text-foreground" data-testid="member-label">
          <UserText truncate>{label ?? name}</UserText>
        </span>
        {detail ? (
          <span className="shrink-0 text-caption text-muted-foreground">{detail}</span>
        ) : null}
      </span>
    </>
  );
  if (!href) {
    return <div className="flex min-h-11 items-center gap-3 py-1">{content}</div>;
  }
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-md py-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        rowLook,
      )}
    >
      {content}
      <ChevronRight
        aria-hidden="true"
        focusable="false"
        className="size-5 shrink-0 text-muted-foreground rtl:-scale-x-100"
      />
    </Link>
  );
}
