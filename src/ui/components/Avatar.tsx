"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";

import { initials } from "../initials";
import { cn } from "../lib/utils";
import { memberColorBackground, type MemberColor } from "../member-colors";
import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "../primitives/avatar";

export type AvatarSize = "sm" | "md" | "lg";

export type AvatarProps = {
  /** The member's display name: read out by screen readers, and the source of the initials. */
  name: string;
  /** Their photo; without one (or while it loads) the initials are shown. */
  photoUrl?: string;
  /** Their member colour (1–12), the background behind the initials. */
  color: MemberColor;
  size?: AvatarSize;
  /** A white ring, on a summary card: the member's colour can be close to the card's (spec 012). */
  ring?: boolean;
};

const sizeClass: Record<AvatarSize, string> = {
  sm: "size-8 text-caption",
  md: "size-10 text-label",
  lg: "size-14 text-subtitle",
};

/** How long a press lasts before it shows the full name, in milliseconds. */
export const LONG_PRESS_MS = 500;

/**
 * A member's photo, or their initials on their member colour (AC-3.7).
 *
 * Spec 006, AC-4.2: the full name shows on hover on a computer (its title),
 * and while it's pressed for half a second on a phone, until the finger lifts.
 * Screen readers hear the full name either way.
 */
export function Avatar({ name, photoUrl, color, size = "md", ring = false }: AvatarProps) {
  const [nameAt, setNameAt] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  useEffect(() => () => clearPress(), []);

  function clearPress() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  function onPointerDown(event: PointerEvent<HTMLSpanElement>) {
    if (event.pointerType === "mouse") return; // the title shows on hover
    longPressed.current = false;
    const element = event.currentTarget;
    clearPress();
    timer.current = setTimeout(() => {
      const box = element.getBoundingClientRect();
      longPressed.current = true;
      setNameAt({ x: box.left + box.width / 2, y: box.top });
    }, LONG_PRESS_MS);
  }

  function onPointerEnd() {
    clearPress();
    setNameAt(null);
  }

  return (
    <>
      <AvatarRoot
        role="img"
        aria-label={name}
        title={name}
        className={cn(
          sizeClass[size],
          ring && "ring-2 ring-hero-foreground",
          "[-webkit-touch-callout:none]",
        )}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerEnd}
        onPointerLeave={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onContextMenu={(event) => {
          if (timer.current || longPressed.current) event.preventDefault();
        }}
        onClickCapture={(event) => {
          // Letting go after a long press doesn't also press a link around it.
          if (longPressed.current) {
            longPressed.current = false;
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        {photoUrl ? <AvatarImage src={photoUrl} alt="" /> : null}
        <AvatarFallback
          aria-hidden="true"
          className={cn(memberColorBackground[color], "text-member-foreground")}
        >
          {initials(name)}
        </AvatarFallback>
      </AvatarRoot>
      {nameAt
        ? createPortal(
            <span
              aria-hidden="true"
              data-testid="avatar-name"
              // Centred on the screen, then moved over the avatar: a screen
              // position, the same in both reading directions.
              className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto w-max rounded-md bg-foreground px-2 py-1 text-caption whitespace-nowrap text-background shadow-md"
              style={{
                transform: `translate(${nameAt.x - document.documentElement.clientWidth / 2}px, ${nameAt.y - 6}px) translateY(-100%)`,
              }}
            >
              <span dir="auto">{name}</span>
            </span>,
            document.body,
          )
        : null}
    </>
  );
}

export type AvatarStackProps = {
  members: { name: string; photoUrl?: string; color: MemberColor }[];
  /** How many avatars to show before "+N". */
  max?: number;
  size?: AvatarSize;
};

/** Several members side by side, overlapping, with "+N" for the rest. */
export function AvatarStack({ members, max = 3, size = "sm" }: AvatarStackProps) {
  const shown = members.slice(0, max);
  const hidden = members.slice(max);
  return (
    <div role="group" className="flex items-center -space-x-2 rtl:space-x-reverse">
      {shown.map((member, index) => (
        <span
          key={`${member.name}-${index}`}
          className="rounded-full ring-2 ring-background look:ring-card"
        >
          <Avatar {...member} size={size} />
        </span>
      ))}
      {hidden.length > 0 ? (
        <span
          role="img"
          aria-label={hidden.map((member) => member.name).join(", ")}
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-muted font-medium text-foreground ring-2 ring-background look:ring-card",
            sizeClass[size],
          )}
        >
          <span aria-hidden="true" dir="ltr">{`+${hidden.length}`}</span>
        </span>
      ) : null}
    </div>
  );
}
