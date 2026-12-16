"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { shrinkPhoto } from "@/lib/photos/resize";
import { PhotoGrid, Text } from "@/ui";

import {
  addPhotoAction,
  removePhotoAction,
  restorePhotoAction,
  type PhotoOwner,
} from "./photo-actions";
import { TaskErrorText } from "./TaskError";
import type { TaskFormError } from "./tasks-server";
import { useTaskUndoToast } from "./useTaskUndoToast";

/** A photo as the page hands it over. */
export type PhotoView = { id: string; url: string };

/** data-model.md: at most 10 photos on one task or event (AC-7.3). */
const MAX_PHOTOS = 10;

/**
 * Photos on a task or an event (spec 007, AC-7.3, AC-7.4; research R8):
 * thumbnails that open full size, "Add photo" (the phone offers its camera
 * and its photos), and a remove button on each, with "Undo". A chosen
 * picture is made smaller on the phone first (1600 px, under 300 KB), like
 * every photo in Homi, then stored.
 */
export function Photos({ owner, photos }: { owner: PhotoOwner; photos: PhotoView[] }) {
  const t = useTranslations("tasks.photos");
  const router = useRouter();
  const undoToast = useTaskUndoToast();
  const chooser = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<TaskFormError | null>(null);
  const [unreadable, setUnreadable] = useState(false);

  const add = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUnreadable(false);
    startTransition(async () => {
      let photo: Blob;
      try {
        photo = await shrinkPhoto(file, "attachment");
      } catch {
        setUnreadable(true);
        return;
      } finally {
        if (chooser.current) chooser.current.value = "";
      }
      const form = new FormData();
      const extension = photo.type === "image/webp" ? "webp" : "jpg";
      form.append("photo", new File([photo], `photo.${extension}`, { type: photo.type }));
      const result = await addPhotoAction(owner, form);
      setError(result?.error ?? null);
      router.refresh();
    });
  };

  const remove = (id: string) => {
    setError(null);
    startTransition(async () => {
      const result = await removePhotoAction(owner, id);
      setError(result?.error ?? null);
      router.refresh();
      if (!result) undoToast(t("removed"), () => restorePhotoAction(owner, id), t("restored"));
    });
  };

  return (
    <section aria-labelledby="photos-title" className="flex flex-col gap-3">
      <Text variant="subtitle" as="h2" id="photos-title">
        {t("title")}
      </Text>
      <PhotoGrid
        photos={photos.map((photo, index) => ({
          id: photo.id,
          url: photo.url,
          label: t("photo", { number: index + 1, count: photos.length }),
          removeLabel: t("remove", { number: index + 1 }),
        }))}
        onRemove={remove}
        add={
          photos.length < MAX_PHOTOS
            ? { label: t("add"), onAdd: () => chooser.current?.click(), disabled: pending }
            : undefined
        }
        closeLabel={t("close")}
      />
      {photos.length >= MAX_PHOTOS ? (
        <Text variant="caption" tone="muted">
          {t("full")}
        </Text>
      ) : null}
      <input
        ref={chooser}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        data-testid="photo-file"
        onChange={(event) => add(event.target.files?.[0])}
      />
      <p role="status" className="text-start text-caption text-muted-foreground">
        {pending ? t("working") : null}
      </p>
      {unreadable ? (
        <p role="alert" className="text-start text-caption text-danger">
          {t("unreadable")}
        </p>
      ) : null}
      <TaskErrorText error={error} />
    </section>
  );
}
