import Link from "next/link";
import type { ReactNode } from "react";

export type TextLinkProps = {
  href: string;
  children: ReactNode;
  /**
   * "inline" (default): text that is a link, underlined on hover, for
   * example a category's name beside its figures. "row": a whole line of
   * text in a bordered row, for example one of Today's lines.
   */
  variant?: "inline" | "row";
};

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const classes = {
  inline: `min-h-11 content-center font-medium text-foreground underline-offset-4 hover:underline ${focus}`,
  row: `flex min-h-11 items-center rounded-lg border border-border bg-card px-3 py-2 text-body text-foreground hover:bg-muted look:border-transparent look:bg-muted look:hover:bg-border ${focus}`,
};

/** A link made of text, at least 44 px tall (spec 009). */
export function TextLink({ href, children, variant = "inline" }: TextLinkProps) {
  return (
    <Link href={href} className={classes[variant]}>
      {children}
    </Link>
  );
}
