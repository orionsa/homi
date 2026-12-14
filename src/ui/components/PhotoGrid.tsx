"use client";

import { useState } from "react";

import { IconGlyph, ImagePlus, X } from "../icons";
import { BottomSheet } from "./BottomSheet";
import { IconButton } from "./IconButton";

export type GridPhoto = {
  /** Stable for the list (the photo's row id). */
  id: string;
  /** Where the app serves it: `/photos/<path>`. */
  url: string;
  /** What screen readers hear for it, already translated: "Photo 1 of 3". */
  label: string;
  /** The remove button's name, already translated: "Remove photo 1". With onRemove only. */
  removeLabel?: string;
};

export type PhotoGridProps = {
  photos: readonly GridPhoto[];
  /** Removes a photo (the page offers "Undo"). Without it there are no remove buttons. */
  onRemove?: (id: string) => void;
  /** An "Add photo" tile at the end: its name, already translated, and what it does. */
  add?: { label: string; onAdd: () => void; disabled?: boolean };
  /** The full-size view's close button, already translated: "Close". */
  closeLabel: string;
};

/**
 * Photos on a task or an event (spec 007, AC-7.3, AC-7.4; research R8):
 * square thumbnails, three to a row, each opening full size in a sheet. An
 * optional remove button on each, and an optional "Add photo" tile. The grid
 * flows from the start edge, so it mirrors in Hebrew.
 */
export function PhotoGrid({ photos, onRemove, add, closeLabel }: PhotoGridProps) {
  const [open, setOpen] = useState<GridPhoto | null>(null);
  return (
    <>
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((photo) => (
          <li key={photo.id} className="relative aspect-square">
            <button
              type="button"
              onClick={() => setOpen(photo)}
              aria-label={photo.label}
              className="size-full overflow-hidden rounded-md bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- served by /photos with its own caching */}
              <img src={photo.url} alt="" className="size-full object-cover" />
            </button>
            {onRemove && photo.removeLabel ? (
              <span className="absolute end-0 top-0">
                <IconButton
                  icon={X}
                  label={photo.removeLabel}
                  variant="secondary"
                  onClick={() => onRemove(photo.id)}
                />
              </span>
            ) : null}
          </li>
        ))}
        {add ? (
          <li className="aspect-square">
            <button
              type="button"
              onClick={add.onAdd}
              disabled={add.disabled}
              className="flex size-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-border text-caption text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconGlyph icon={ImagePlus} />
              <span>{add.label}</span>
            </button>
          </li>
        ) : null}
      </ul>
      <BottomSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpen(null))}
        title={open?.label ?? ""}
        closeLabel={closeLabel}
      >
        {open ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by /photos with its own caching
          <img src={open.url} alt="" className="mx-auto max-h-[75vh] w-auto rounded-md" />
        ) : null}
      </BottomSheet>
    </>
  );
}
