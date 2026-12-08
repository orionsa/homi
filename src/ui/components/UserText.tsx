import type { ReactNode } from "react";

export type UserTextProps = {
  /** One line, cut with "…" at the text's own end when too long. */
  truncate?: boolean;
  children: ReactNode;
};

/**
 * Text a person typed, such as a name or a house name. It keeps its own
 * direction, so a Hebrew name on an English screen (or the reverse) keeps its
 * word order and, when cut, loses its own end rather than its beginning. It
 * still starts where the screen's lines start, next to an avatar for example.
 *
 * Usually reached through `Text`'s `userText` and `MemberRow`; use it
 * directly only inside another component.
 */
export function UserText({ truncate = false, children }: UserTextProps) {
  if (!truncate) return <bdi>{children}</bdi>;
  // An inline block as wide as the text (at most the line): it sits at the
  // line's start, while inside it the text runs in its own direction and is
  // cut at its own end.
  return (
    <span dir="auto" className="inline-block max-w-full truncate align-top">
      {children}
    </span>
  );
}
