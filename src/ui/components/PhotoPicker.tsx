"use client";

import { ImageIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { shrinkPhoto } from "@/lib/photos/resize";
import type { PhotoKind } from "@/lib/photos/paths";

import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { Button } from "./Button";

export type PhotoPickerProps = {
  /** What the photo is, for example "Your photo" or "Cover photo". */
  label: string;
  /** A member's photo (round, shrunk to 512 px) or the house's cover (wide, 1600 px). */
  kind: PhotoKind;
  /** The photo already stored, if any. */
  photoUrl?: string;
  /** For a member's photo: whose initials to show without one. */
  member?: { name: string; color: MemberColor };
  /**
   * For forms: the shrunk picture is sent as a file under this name, and
   * `<name>_remove` is sent as "1" when the photo was removed.
   */
  name?: string;
  chooseLabel: string;
  changeLabel: string;
  removeLabel: string;
  /** Shown when a chosen picture can't be read. */
  unreadableMessage: string;
  /** The shrunk picture, or null when removed. */
  onChange?: (photo: Blob | null) => void;
  disabled?: boolean;
};

/**
 * Choosing a photo (spec 002, T008; research R9). The picture is made smaller
 * on the phone first (src/lib/photos/resize.ts: under 300 KB), then shown, and
 * handed to the form or to `onChange`. Nothing is uploaded until the form is
 * saved.
 */
export function PhotoPicker({
  label,
  kind,
  photoUrl,
  member,
  name,
  chooseLabel,
  changeLabel,
  removeLabel,
  unreadableMessage,
  onChange,
  disabled = false,
}: PhotoPickerProps) {
  const labelId = useId();
  const chooser = useRef<HTMLInputElement>(null);
  const formFile = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | undefined>(photoUrl);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unreadable, setUnreadable] = useState(false);

  // Free the shrunk picture's temporary address when it's replaced or the picker goes.
  useEffect(() => {
    return () => {
      if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const setFormFile = (photo: Blob | null) => {
    if (!formFile.current) return;
    const files = new DataTransfer();
    if (photo) {
      const extension = photo.type === "image/webp" ? "webp" : "jpg";
      files.items.add(new File([photo], `photo.${extension}`, { type: photo.type }));
    }
    formFile.current.files = files.files;
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setUnreadable(false);
    try {
      const photo = await shrinkPhoto(file, kind);
      setPreview(URL.createObjectURL(photo));
      setRemoved(false);
      setFormFile(photo);
      onChange?.(photo);
    } catch {
      setUnreadable(true);
    } finally {
      setBusy(false);
      if (chooser.current) chooser.current.value = "";
    }
  };

  const remove = () => {
    setPreview(undefined);
    setRemoved(true);
    setUnreadable(false);
    setFormFile(null);
    onChange?.(null);
  };

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
      <span id={labelId} className="text-start text-label font-medium text-foreground">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        {kind === "member" && member ? (
          <Avatar name={member.name} color={member.color} photoUrl={preview} size="lg" />
        ) : (
          <span className="flex aspect-video w-full max-w-xs items-center justify-center overflow-hidden rounded-lg bg-muted">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local preview, not a page image
              <img src={preview} alt="" className="size-full object-cover" />
            ) : (
              <ImageIcon
                aria-hidden="true"
                focusable="false"
                className="size-8 text-muted-foreground"
              />
            )}
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            loading={busy}
            disabled={disabled}
            onClick={() => chooser.current?.click()}
          >
            {preview ? changeLabel : chooseLabel}
          </Button>
          {preview ? (
            <Button variant="ghost" disabled={disabled || busy} onClick={remove}>
              {removeLabel}
            </Button>
          ) : null}
        </div>
      </div>
      <input
        ref={chooser}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => void choose(event.target.files?.[0])}
      />
      {name ? (
        <>
          <input ref={formFile} type="file" name={name} tabIndex={-1} aria-hidden="true" hidden />
          <input type="hidden" name={`${name}_remove`} value={removed ? "1" : ""} />
        </>
      ) : null}
      {unreadable ? (
        <p role="alert" className="text-start text-caption text-danger">
          {unreadableMessage}
        </p>
      ) : null}
    </div>
  );
}
