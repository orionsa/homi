import { initials } from "../initials";
import { cn } from "../lib/utils";
import { memberColorBackground, type MemberColor } from "../member-colors";
import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "../primitives/avatar";

export type AvatarSize = "sm" | "md" | "lg";

export type AvatarProps = {
  /** The member's display name: read out by screen readers, and the source of the initials. */
  name: string;
  /** Their photo; without one (or while it loads) the initials are shown. */
  photoUrl?: string;
  /** Their member colour (1–12), the background behind the initials. */
  color: MemberColor;
  size?: AvatarSize;
};

const sizeClass: Record<AvatarSize, string> = {
  sm: "size-8 text-caption",
  md: "size-10 text-label",
  lg: "size-14 text-subtitle",
};

/** A member's photo, or their initials on their member colour (AC-3.7). */
export function Avatar({ name, photoUrl, color, size = "md" }: AvatarProps) {
  return (
    <AvatarRoot role="img" aria-label={name} className={sizeClass[size]}>
      {photoUrl ? <AvatarImage src={photoUrl} alt="" /> : null}
      <AvatarFallback
        aria-hidden="true"
        className={cn(memberColorBackground[color], "text-member-foreground")}
      >
        {initials(name)}
      </AvatarFallback>
    </AvatarRoot>
  );
}

export type AvatarStackProps = {
  members: { name: string; photoUrl?: string; color: MemberColor }[];
  /** How many avatars to show before "+N". */
  max?: number;
  size?: AvatarSize;
};

/** Several members side by side, overlapping, with "+N" for the rest. */
export function AvatarStack({ members, max = 3, size = "sm" }: AvatarStackProps) {
  const shown = members.slice(0, max);
  const hidden = members.slice(max);
  return (
    <div role="group" className="flex items-center -space-x-2 rtl:space-x-reverse">
      {shown.map((member, index) => (
        <span key={`${member.name}-${index}`} className="rounded-full ring-2 ring-background">
          <Avatar {...member} size={size} />
        </span>
      ))}
      {hidden.length > 0 ? (
        <span
          role="img"
          aria-label={hidden.map((member) => member.name).join(", ")}
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-muted font-medium text-foreground ring-2 ring-background",
            sizeClass[size],
          )}
        >
          <span aria-hidden="true" dir="ltr">{`+${hidden.length}`}</span>
        </span>
      ) : null}
    </div>
  );
}
