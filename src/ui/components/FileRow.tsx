import { ExternalLink, FileImage, FileText, IconGlyph, RefreshCw, Trash2 } from "../icons";
import { buttonSizeToPrimitive, buttonVariantToPrimitive, Button } from "./Button";
import { Button as ButtonPrimitive } from "../primitives/button";
import { cn } from "../lib/utils";
import { rowIconLook } from "./row-styles";
import { UserText } from "./UserText";

export type FileRowProps = {
  /** A PDF or a photo: only the icon changes. */
  kind: "pdf" | "photo";
  /** The file's name, as it was uploaded. */
  name: string;
  /** Its size, already formatted: "1.2 MB", "240 KB". */
  size: string;
  /** "Open": where the file is served; it opens in a new tab. */
  open?: { label: string; href: string };
  /** "Replace": choosing another file is up to the screen. */
  replace?: { label: string; onReplace: () => void; disabled?: boolean };
  /** "Remove". */
  remove?: { label: string; onRemove: () => void; loading?: boolean; disabled?: boolean };
};

/**
 * A document's one file (spec 010, AC-1.5, AC-6.4): a PDF's or a photo's
 * icon, its name and size, and the buttons that apply: "Open" (in a new
 * tab, through Homi's own address), "Replace" and "Remove". Every text is
 * passed in; laid out with start and end only, so it mirrors in Hebrew; the
 * file's name keeps its own direction.
 */
export function FileRow({ kind, name, size, open, replace, remove }: FileRowProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 look:rounded-xl look:border-transparent look:p-4">
      <div className="flex min-w-0 items-start gap-3 look:items-center">
        <span
          aria-hidden="true"
          className={cn("mt-0.5 shrink-0 text-muted-foreground", rowIconLook)}
        >
          <IconGlyph icon={kind === "pdf" ? FileText : FileImage} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="max-w-full text-body break-words text-foreground">
            <UserText>{name}</UserText>
          </span>
          <span className="text-caption text-muted-foreground">{size}</span>
        </span>
      </div>
      {open || replace || remove ? (
        <div className="flex flex-wrap gap-2">
          {open ? (
            <ButtonPrimitive
              asChild
              variant={buttonVariantToPrimitive.secondary}
              size={buttonSizeToPrimitive.sm}
            >
              <a href={open.href} target="_blank" rel="noopener noreferrer">
                <IconGlyph icon={ExternalLink} />
                <span>{open.label}</span>
              </a>
            </ButtonPrimitive>
          ) : null}
          {replace ? (
            <Button
              variant="ghost"
              size="sm"
              icon={RefreshCw}
              disabled={replace.disabled}
              onClick={replace.onReplace}
            >
              {replace.label}
            </Button>
          ) : null}
          {remove ? (
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              loading={remove.loading}
              disabled={remove.disabled}
              onClick={remove.onRemove}
            >
              {remove.label}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
