import { ChevronRight, ListChecks } from "lucide-react";
import Link from "next/link";

import { Card } from "./Card";

export type ChecklistStep = {
  /** Stable id, for example "you". */
  key: string;
  label: string;
  /** Where finishing this step happens. */
  href: string;
};

export type ChecklistCardProps = {
  title: string;
  /** The steps still to do. With none, the card isn't shown at all. */
  steps: ChecklistStep[];
};

/**
 * The setup checklist on the home screen (spec 002, T008; AC-1.7): the
 * onboarding steps still to do, each a link to it. Nothing when all are done.
 */
export function ChecklistCard({ title, steps }: ChecklistCardProps) {
  if (steps.length === 0) return null;
  const headingId = "setup-checklist-title";
  return (
    <Card padding="md">
      <section aria-labelledby={headingId} className="flex flex-col gap-2">
        <h2
          id={headingId}
          className="flex items-center gap-2 text-start text-subtitle font-medium text-foreground look:text-body look:text-muted-foreground"
        >
          <ListChecks aria-hidden="true" focusable="false" className="size-5 text-accent" />
          {title}
        </h2>
        <ul className="flex flex-col">
          {steps.map((step) => (
            <li key={step.key}>
              <Link
                href={step.href}
                className="flex min-h-11 items-center justify-between gap-2 rounded-md text-start text-body text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span>{step.label}</span>
                <ChevronRight
                  aria-hidden="true"
                  focusable="false"
                  className="size-5 shrink-0 text-muted-foreground rtl:-scale-x-100"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}
