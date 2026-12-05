import type { ReactNode } from "react";

import { IconGlyph, type Icon } from "../icons";
import { Text } from "./Text";

export type EmptyStateProps = {
  /** A simple picture of what's missing; decorative. */
  icon: Icon;
  /** What's empty, in a few words ("No tasks yet"). */
  title: string;
  /** What to do first ("Add the next doctor's appointment."). */
  description?: string;
  /** Usually one Button that does the first thing. */
  action?: ReactNode;
};

/**
 * What a list or screen shows while it has nothing in it: a friendly line
 * saying what to do first (docs/product/ui-ux.md; contracts/ui-components.md).
 */
export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <section className="flex flex-col items-center gap-3 px-4 py-8">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-7">
        <IconGlyph icon={icon} />
      </span>
      <Text variant="subtitle">{title}</Text>
      {description ? <Text tone="muted">{description}</Text> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </section>
  );
}
