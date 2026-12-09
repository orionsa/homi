import Link from "next/link";

import { formatMoney } from "@/lib/format";

import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { Chip, type ChipTone } from "./Chip";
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
  /** Who paid (or whose income): their avatar, named for screen readers. */
  person?: { name: string; color: MemberColor; photoUrl?: string };
  /** Status chips under the label. */
  statuses?: readonly MoneyRowStatus[];
  /** Where pressing the row goes, for example the expense's page. */
  href: string;
};

/**
 * One amount in a list (spec 003, research R15): an expense, a bill or an
 * income entry. The whole row is a link at least 44 px tall. The amount sits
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
}: MoneyRowProps) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center gap-3 rounded-md px-1 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {emoji ? (
        <span aria-hidden="true" className="w-8 shrink-0 text-center text-title">
          {emoji}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-1 text-start">
        <span className="truncate text-body text-foreground">
          <UserText truncate>{label}</UserText>
        </span>
        {detail ? (
          <span className="truncate text-caption text-muted-foreground">{detail}</span>
        ) : null}
        {statuses.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {statuses.map((status) => (
              <Chip key={status.label} tone={status.tone}>
                {status.label}
              </Chip>
            ))}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <bdi dir="ltr" className="text-body font-medium whitespace-nowrap text-foreground">
          {formatMoney(amount)}
        </bdi>
        {person ? <Avatar size="sm" {...person} /> : null}
      </span>
    </Link>
  );
}
