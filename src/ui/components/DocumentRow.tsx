import Link from "next/link";

import { Car, FileText, IconGlyph } from "../icons";
import { cn } from "../lib/utils";
import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { Chip, type ChipTone } from "./Chip";
import { rowIconLook, rowLook } from "./row-styles";
import { UserText } from "./UserText";

/** Whose a document is: a member (kids included) or a car. Without one, it's the house's. */
export type DocumentRowOwner =
  | {
      kind: "member";
      /** Their full name, for the avatar's initials. */
      name: string;
      /** What the chip says, already translated: "Noam", or "Avi (former member)". */
      label: string;
      color: MemberColor;
      photoUrl?: string;
    }
  | {
      kind: "car";
      /** The car's name, as typed: "Mazda 3". */
      label: string;
      /** For screen readers, already translated: "Car". */
      carLabel: string;
    };

export type DocumentRowProps = {
  /** The document's name, as typed. */
  name: string;
  /** Its type, already translated: "Car test", "Passport". */
  typeLabel: string;
  owner?: DocumentRowOwner;
  /** The expiry date, already formatted: "31/03/2027". */
  expiresOn: string;
  /** How far away it is, already translated: "in 12 days", "expires today", "expired 3 days ago". */
  distance: string;
  /** Expired, or expiring today: the distance is shown as a warning (in words too). */
  urgent?: boolean;
  /**
   * Where its renewal stands, in words, already translated: "Dana has it",
   * "Open pool", "Renewed? Enter the new expiry date", "Renewal cancelled".
   * Its tone only adds to the words.
   */
  state?: { label: string; tone: ChipTone };
  /** The document's page. */
  href: string;
};

/**
 * One document in a list (spec 010, AC-3.2): its name, type, whose it is (a
 * member's avatar and a chip in their colour, or a car), its expiry date and
 * how far away it is, and its renewal state in words. The whole row is one
 * link at least 44 px tall. Laid out with start and end only, so it mirrors
 * in Hebrew; typed text keeps its own direction.
 */
export function DocumentRow({
  name,
  typeLabel,
  owner,
  expiresOn,
  distance,
  urgent = false,
  state,
  href,
}: DocumentRowProps) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-11 items-start gap-3 rounded-md px-1 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring look:items-center",
        rowLook,
      )}
    >
      <span aria-hidden="true" className={cn("mt-0.5 shrink-0 text-muted-foreground", rowIconLook)}>
        <IconGlyph icon={FileText} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="max-w-full text-body break-words text-foreground">
          <UserText>{name}</UserText>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
          {owner ? <Owner owner={owner} /> : null}
          <span>{typeLabel}</span>
          <span>{expiresOn}</span>
          <span className={cn(urgent && "font-medium text-warning")}>{distance}</span>
        </span>
        {state ? (
          <span className="flex">
            <Chip tone={state.tone} wrap="look">
              {state.label}
            </Chip>
          </span>
        ) : null}
      </span>
    </Link>
  );
}

/** Whose it is: a member's avatar and a chip in their colour, or a car icon and its name. */
function Owner({ owner }: { owner: DocumentRowOwner }) {
  if (owner.kind === "member") {
    return (
      <span className="flex min-w-0 items-center gap-1">
        {/* Screen readers hear the label, not the avatar's name again. */}
        <span aria-hidden="true" className="shrink-0">
          <Avatar size="sm" name={owner.name} color={owner.color} photoUrl={owner.photoUrl} />
        </span>
        <Chip memberColor={owner.color} userText>
          {owner.label}
        </Chip>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="shrink-0">
        <IconGlyph icon={Car} />
        <span className="sr-only">{owner.carLabel}</span>
      </span>
      <Chip tone="neutral" userText>
        {owner.label}
      </Chip>
    </span>
  );
}
