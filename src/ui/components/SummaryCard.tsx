import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "../lib/utils";
import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { heroPanelClass } from "./HeroPanel";
import { UserText } from "./UserText";

export type SummaryPerson = {
  name: string;
  /** Shown beside the avatar when it's one person: `memberLabels`' name. */
  label: string;
  color: MemberColor;
  photoUrl?: string;
};

export type SummaryCardProps = {
  /** The big number, already formatted: "40", "16:30", "₪1,880.00". */
  value: string;
  /** What it counts, smaller and after it: "min", "days". */
  unit?: string;
  /** What the number is, above it, already translated: "Next in". */
  label: string;
  /**
   * The whole card in one sentence, already translated: "Next: dentist in 40
   * minutes, at 08:30, Noa." It's all a screen reader hears (AC-3.7), so it
   * must have every fact that's drawn.
   */
  sentence: string;
  /** The name of the one thing the card is about, as typed: at most two lines, then "…". */
  title?: string;
  /** How many others there are at the same moment, beside the title: "+1". */
  more?: number;
  /**
   * Short facts under the title: a time, a date, a place. Typed text is fine.
   * One with no letters ("18:00–19:30") runs in the page's direction, as on a row.
   */
  details?: readonly string[];
  /** A warning in words, such as "₪240.00 over budget". */
  chip?: string;
  /** `SummaryBars`. */
  bars?: ReactNode;
  /** Whose it is: at most three avatars, then "+2". */
  people?: readonly SummaryPerson[];
  /** Where the card leads, when it's about one thing. */
  href?: string;
};

const MOST_PEOPLE = 3;

/**
 * The coloured card a main screen opens with (spec 012, US3; contracts/
 * summary-cards.md): one big number, what it is, and a few facts. Only in the
 * new look: a page draws it only then.
 *
 * With `href` the whole card is one link named by `sentence`. Without, the
 * sentence is text for screen readers only. What's drawn is hidden from them.
 */
export function SummaryCard({ sentence, href, ...drawn }: SummaryCardProps) {
  const card = (
    <span className={cn("relative block w-full min-w-0 p-4.5 text-start", heroPanelClass)}>
      <span className="sr-only">{sentence}</span>
      <Drawing {...drawn} />
    </span>
  );
  // The link is around the card, not the card itself, so its focus ring has
  // the page's colour rather than the card's.
  return href ? (
    <Link
      href={href}
      data-testid="summary-card"
      className="block w-full min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {card}
    </Link>
  ) : (
    <div data-testid="summary-card" className="w-full min-w-0">
      {card}
    </div>
  );
}

function Drawing({
  value,
  unit,
  label,
  title,
  more = 0,
  details = [],
  chip,
  bars,
  people = [],
}: Omit<SummaryCardProps, "sentence" | "href">) {
  const only = people.length === 1 ? people[0] : undefined;
  return (
    <span aria-hidden="true" className="flex min-w-0 flex-col gap-4">
      <span className="flex min-w-0 flex-col gap-2">
        <span className="text-label text-hero-muted">{label}</span>
        <BigNumber value={value} unit={unit} />
        {chip ? (
          // A light chip in both modes: red isn't readable on the card itself.
          <span
            data-testid="summary-chip"
            className="w-fit max-w-full rounded-xl bg-hero-foreground px-3 py-1 text-label font-bold text-danger"
          >
            {chip}
          </span>
        ) : null}
      </span>
      {title || details.length > 0 || people.length > 0 ? (
        <span className="flex min-w-0 flex-col gap-2">
          {title ? (
            // As wide as its text, so a short title in the other language still
            // starts where the card's lines start (see UserText).
            <span className="flex min-w-0 items-baseline gap-2">
              <span
                dir="auto"
                data-testid="summary-title"
                className="line-clamp-2 w-fit max-w-full min-w-0 text-subtitle font-bold wrap-anywhere"
              >
                {title}
              </span>
              {more > 0 ? (
                <span dir="ltr" data-testid="summary-more" className="shrink-0 text-hero-muted">
                  {`+${more}`}
                </span>
              ) : null}
            </span>
          ) : null}
          {people.length > 0 || details.length > 0 ? (
            <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-body text-hero-muted">
              {people.length > 0 ? (
                <span className="flex min-w-0 items-center gap-1.5">
                  {people.slice(0, MOST_PEOPLE).map(({ name, color, photoUrl }, index) => (
                    <Avatar
                      key={`${name}-${index}`}
                      name={name}
                      color={color}
                      photoUrl={photoUrl}
                      size="sm"
                      ring
                    />
                  ))}
                  {people.length > MOST_PEOPLE ? (
                    <span dir="ltr">{`+${people.length - MOST_PEOPLE}`}</span>
                  ) : null}
                  {only ? (
                    <span className="min-w-0 ps-0.5 text-hero-foreground">
                      <UserText>{only.label}</UserText>
                    </span>
                  ) : null}
                </span>
              ) : null}
              {details.map((detail, index) => (
                <span key={index} className="min-w-0 wrap-anywhere">
                  {/\p{L}/u.test(detail) ? <UserText>{detail}</UserText> : detail}
                </span>
              ))}
            </span>
          ) : null}
        </span>
      ) : null}
      {bars}
    </span>
  );
}

/** How small the unit is, next to its number. */
const UNIT = 0.4;

/**
 * The number on one line, never cut: 64 px, then 48 and 36 as it gets longer.
 * The second part of `min()` is a safety net for a card too narrow even for
 * that (large text on a small phone): the size at which it just fits.
 */
function BigNumber({ value, unit }: { value: string; unit?: string }) {
  const size = numberSize(value, unit);
  const width = widthInEm(value) + (unit ? widthInEm(` ${unit}`) * UNIT : 0);
  return (
    <span className="@container block w-full">
      <span
        data-testid="summary-value"
        data-size={size}
        className="block w-fit leading-none font-bold whitespace-nowrap"
        style={{ fontSize: `min(var(${sizeToken[size]}), ${(100 / width).toFixed(2)}cqi)` }}
      >
        <bdi>{value}</bdi>
        {unit ? <span style={{ fontSize: `${UNIT}em` }}>{` ${unit}`}</span> : null}
      </span>
    </span>
  );
}

type NumberSize = "large" | "medium" | "small";

const sizeToken: Record<NumberSize, string> = {
  large: "--text-summary-size",
  medium: "--text-summary-md-size",
  small: "--text-summary-sm-size",
};

/** The characters drawn: formatMoney's direction marks take no room. */
const drawnCharacters = (text: string) => [...text].filter((one) => !/\p{Cf}/u.test(one));

/** By how long it is: "16:30" is large, "₪1,880.00" medium, "₪12,345.00" small. */
export function numberSize(value: string, unit = ""): NumberSize {
  const length = drawnCharacters(value).length + drawnCharacters(unit).length * UNIT;
  if (length <= 5) return "large";
  return length <= 9 ? "medium" : "small";
}

/** Bold Google Sans, measured: how wide each digit is, as a share of its size. */
const digitWidths = [0.67, 0.46, 0.55, 0.58, 0.62, 0.58, 0.58, 0.56, 0.6, 0.58];

/** About how wide a bold text is, as a multiple of its size; letters are taken as wide ones. */
function widthInEm(text: string): number {
  let width = 0;
  for (const character of drawnCharacters(text)) {
    if (/\d/.test(character)) width += digitWidths[Number(character)]!;
    else if (/[\s.,:'"׳״]/u.test(character)) width += 0.28;
    else if (/\p{Sc}/u.test(character)) width += 0.96;
    else width += 0.9;
  }
  // A hair of room, so rounding never cuts it.
  return Math.max(width * 1.01, 0.5);
}
