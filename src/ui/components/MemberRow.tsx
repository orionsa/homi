import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { UserText } from "./UserText";

export type MemberRowProps = {
  name: string;
  color: MemberColor;
  photoUrl?: string;
  /** A second line, for example the member's role. */
  detail?: string;
  /** Where pressing the row goes; without it the row is plain text. */
  href?: string;
};

/**
 * One member in a list (spec 002, T015; the members screen): avatar, name and
 * a detail such as the role. With `href` the whole row is a link, 44 px tall
 * or more, with an arrow at its end. The avatar is hidden from screen readers
 * because the name is right next to it.
 */
export function MemberRow({ name, color, photoUrl, detail, href }: MemberRowProps) {
  const content = (
    <>
      <span aria-hidden="true" className="shrink-0">
        <Avatar name={name} color={color} photoUrl={photoUrl} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-start">
        <span className="truncate text-body text-foreground">
          <UserText truncate>{name}</UserText>
        </span>
        {detail ? (
          <span className="truncate text-caption text-muted-foreground">{detail}</span>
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
      className="flex min-h-11 items-center gap-3 rounded-md py-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
