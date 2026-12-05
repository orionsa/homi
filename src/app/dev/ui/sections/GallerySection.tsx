import type { ReactNode } from "react";

import { Text } from "@/ui";

/**
 * One component's part of the gallery: a heading with its name in the page's
 * language and its name in code (as in contracts/ui-components.md), then its
 * rows of examples.
 */
export function GallerySection({
  code,
  name,
  children,
}: {
  /** The component's name in code, for example "IconButton". */
  code: string;
  /** Its name in the page's language. */
  name: string;
  children: ReactNode;
}) {
  const headingId = `gallery-${code}`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 border-t border-border pt-6"
    >
      <Text as="h2" variant="title" id={headingId}>
        {name}
        {/* The name in code too, unless it reads the same ("Button" in English). */}
        {name !== code ? (
          <>
            {" "}
            <Text as="span" variant="caption" tone="muted">
              {code}
            </Text>
          </>
        ) : null}
      </Text>
      {children}
    </section>
  );
}

/** A row of examples under a short caption saying what they show. */
export function GalleryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
