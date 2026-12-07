import { cn } from "../lib/utils";

export type StepsProps = {
  /** The step being shown, from 1. */
  current: number;
  total: number;
  /** What it says, in the page's language, for example "Step 2 of 3". */
  label: string;
};

/**
 * Where someone is in a few guided steps (spec 002, T007): the words, and a
 * bar per step, filled up to this one in the house accent colour. The bars
 * are decoration; the words say it.
 */
export function Steps({ current, total, label }: StepsProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-start text-caption text-muted-foreground">{label}</p>
      <div aria-hidden="true" className="flex gap-1">
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={cn("h-1 flex-1 rounded-full", index < current ? "bg-accent" : "bg-muted")}
          />
        ))}
      </div>
    </div>
  );
}
