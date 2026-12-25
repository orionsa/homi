import { hatchOnHero } from "../hatch";
import { cn } from "../lib/utils";
import { memberBarBackground, type MemberColor } from "../member-colors";

/**
 * One half hour of a day: nothing, something in a member's colour, or
 * something that's no one's in particular ("neutral": an event, or an
 * appointment nobody has).
 */
export type TimelineSlot = MemberColor | "neutral" | null;

/** One day of a week: its letter, how many things it has, and whether it's today. */
export type SummaryColumn = { letter: string; count: number; current: boolean };

export type SummaryBarsProps =
  | {
      kind: "timeline";
      slots: readonly TimelineSlot[];
      /** The slot that's now, marked underneath; null when now is outside them. */
      nowIndex: number | null;
      /** The times at the two ends, already formatted ("07:00", "22:00"). */
      startLabel: string;
      endLabel: string;
    }
  | { kind: "columns"; columns: readonly SummaryColumn[] }
  | {
      kind: "share";
      /** How many bars there are. */
      of: number;
      /** How many are solid, and how many after them are hatched (`shareBars` works both out). */
      filled: number;
      hatched: number;
    };

/** A day's column draws at most this many blocks; the card's number stays exact. */
export const MOST_BLOCKS = 4;

/**
 * The bars on a summary card (spec 012, AC-3.7; contracts/summary-cards.md):
 * a day by the half hour, a week by the day, or a share of something.
 *
 * Only a drawing: hidden from screen readers, which hear the card's sentence.
 * They run from the line's start, so from the right in Hebrew, and nothing
 * moves. What's filled is taller, today is bold and what's estimated is
 * hatched, so no colour has to be told apart.
 */
export function SummaryBars(props: SummaryBarsProps) {
  return (
    <div aria-hidden="true" data-testid={`summary-bars-${props.kind}`} className="w-full">
      {props.kind === "timeline" ? <Timeline {...props} /> : null}
      {props.kind === "columns" ? <Columns {...props} /> : null}
      {props.kind === "share" ? <Share {...props} /> : null}
    </div>
  );
}

type Of<Kind extends SummaryBarsProps["kind"]> = Extract<SummaryBarsProps, { kind: Kind }>;

function Timeline({ slots, nowIndex, startLabel, endLabel }: Of<"timeline">) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-10 items-end gap-0.5">
        {slots.map((slot, index) => (
          <span key={index} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
            <span
              data-bar={slot === null ? "empty" : "filled"}
              className={cn(
                "w-full rounded-sm",
                slot === null ? "h-3 bg-hero-bar" : "h-7",
                slot === "neutral" && "bg-hero-foreground",
                typeof slot === "number" && memberBarBackground[slot],
              )}
            />
            <span
              data-now={index === nowIndex ? "" : undefined}
              className={cn("h-1 w-full rounded-full", index === nowIndex && "bg-bright")}
            />
          </span>
        ))}
      </div>
      <div className="flex justify-between text-caption text-hero-muted">
        <span dir="ltr">{startLabel}</span>
        <span dir="ltr">{endLabel}</span>
      </div>
    </div>
  );
}

function Columns({ columns }: Of<"columns">) {
  return (
    <div className="flex items-end gap-1.5">
      {columns.map(({ letter, count, current }, index) => (
        <span key={index} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          {count === 0 ? (
            <span data-bar="empty" className="h-1 w-full rounded-full bg-hero-bar" />
          ) : null}
          {Array.from({ length: Math.min(count, MOST_BLOCKS) }, (_, block) => (
            <span
              key={block}
              data-bar="filled"
              className={cn("h-3 w-full rounded-sm", current ? "bg-bright" : "bg-hero-muted")}
            />
          ))}
          <span
            data-current={current ? "" : undefined}
            className={cn(
              "text-caption",
              current ? "font-bold text-hero-foreground underline" : "text-hero-muted",
            )}
          >
            {letter}
          </span>
        </span>
      ))}
    </div>
  );
}

function Share({ of, filled, hatched }: Of<"share">) {
  return (
    <div className="flex h-8 items-end gap-0.5">
      {Array.from({ length: of }, (_, index) => {
        const part = index < filled ? "filled" : index < filled + hatched ? "hatched" : "empty";
        return (
          <span
            key={index}
            data-bar={part}
            className={cn(
              "min-w-0 flex-1 rounded-sm",
              part === "empty" ? "h-5 bg-hero-bar" : "h-full",
              part === "filled" && "bg-bright",
            )}
            style={part === "hatched" ? hatchOnHero : undefined}
          />
        );
      })}
    </div>
  );
}

/**
 * How many of `of` bars to fill for `value` out of `max` (contracts/
 * summary-cards.md, "Money, the month"): at least one once there's anything,
 * and all of them only from 100%, so neither "a little" nor "almost all" is
 * rounded away. `estimate` is the part of `value` that isn't real yet; its
 * bars are hatched, at least one of each when there's room for both.
 */
export function shareBars({
  of,
  value,
  max,
  estimate = 0,
}: {
  of: number;
  value: number;
  max: number;
  estimate?: number;
}): { filled: number; hatched: number } {
  if (value <= 0 || max <= 0) return { filled: 0, hatched: 0 };
  const total = value >= max ? of : Math.max(Math.min(Math.round((value / max) * of), of - 1), 1);
  const notYetReal = Math.min(Math.max(estimate, 0), value);
  if (notYetReal === 0) return { filled: total, hatched: 0 };
  if (notYetReal === value) return { filled: 0, hatched: total };
  if (total === 1) return { filled: 1, hatched: 0 };
  const hatched = Math.min(Math.max(Math.round((notYetReal / value) * total), 1), total - 1);
  return { filled: total - hatched, hatched };
}
