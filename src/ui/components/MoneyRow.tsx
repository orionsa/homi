import Link from "next/link";

import { formatMoney } from "@/lib/format";

import type { MemberColor } from "../member-colors";
import { cn } from "../lib/utils";
import { Avatar } from "./Avatar";
import { Chip, type ChipTone } from "./Chip";
import { rowLook } from "./row-styles";
import { RowEmoji } from "./RowEmoji";
import { UserText } from "./UserText";

export type MoneyRowStatus = {
  /** The chip's text, already translated: "Estimate", "Refunded", "Former member" … */
  label: string;
  /** See Chip: "estimate", "info" (expected), "success" (refunded), "neutral" (nice-to-have, former member). */
  tone: ChipTone;
};

export type MoneyRowProps = {
  /** In agorot; shown as "₪1,250.00". */
  amount: number;
  /** What it was: the description or the category's name, as typed. */
  label: string;
  /** A second line, for example the date and the category. */
  detail?: string;
  /** The category's emoji at the start of the row. */
  emoji?: string;
  /**
   * Who paid (or whose income): their avatar, named for screen readers, and
   * `label` beside it: their first name, or their full name when it clashes
   * (memberLabels, spec 006 AC-4.1).
   */
  person?: { name: string; label?: string; color: MemberColor; photoUrl?: string };
  /** Status chips under the label. */
  statuses?: readonly MoneyRowStatus[];
} & (
  | {
      /** Where pressing the row goes, for example the expense's page. */
      href: string;
      onPress?: undefined;
    }
  | {
      /** What pressing it does, when it has no page of its own (a row still to be imported). */
      onPress: () => void;
      href?: undefined;
    }
);

/**
 * One amount in a list (spec 003, research R15): an expense, a bill or an
 * income entry. The whole row is a link (or a button) at least 44 px tall. The amount sits
 * at the line's end and keeps its own direction, so "-₪50.00" reads the same
 * in Hebrew.
 */
export function MoneyRow({
  amount,
  label,
  detail,
  emoji,
  person,
  statuses = [],
  href,
  onPress,
}: MoneyRowProps) {
  const className = cn(
    "flex min-h-11 items-center gap-3 rounded-md px-1 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    rowLook,
  );
  const content = (
    <>
      {emoji ? <RowEmoji emoji={emoji} /> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-1 text-start">
        <span className="truncate text-body text-foreground">
          <UserText truncate>{label}</UserText>
        </span>
        {/* On a computer the detail and the chips share a line (spec 006, AC-2.4). */}
        {detail || statuses.length > 0 ? (
          <span className="flex min-w-0 flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-3">
            {detail ? (
              <span className="truncate text-caption text-muted-foreground look:whitespace-normal">
                {detail}
              </span>
            ) : null}
            {statuses.length > 0 ? (
              <span className="flex min-w-0 flex-wrap gap-1">
                {statuses.map((status) => (
                  <Chip key={status.label} tone={status.tone} wrap>
                    {status.label}
                  </Chip>
                ))}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <bdi dir="ltr" className="text-body font-medium whitespace-nowrap text-foreground">
          {formatMoney(amount)}
        </bdi>
        {person ? (
          <span className="flex max-w-32 min-w-0 items-center gap-1">
            {person.label ? (
              // Screen readers hear the avatar's full name; this is for the eyes.
              <span
                aria-hidden="true"
                className="min-w-0 truncate text-caption text-muted-foreground"
                data-testid="money-row-person"
              >
                <UserText truncate>{person.label}</UserText>
              </span>
            ) : null}
            <span className="shrink-0">
              <Avatar
                size="sm"
                name={person.name}
                color={person.color}
                photoUrl={person.photoUrl}
              />
            </span>
          </span>
        ) : null}
      </span>
    </>
  );
  return href === undefined ? (
    <button type="button" onClick={onPress} className={cn(className, "w-full")}>
      {content}
    </button>
  ) : (
    <Link href={href} className={className}>
      {content}
    </Link>
  );
}
