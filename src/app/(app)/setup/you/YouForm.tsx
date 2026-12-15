"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, ColorPicker, Input, PhotoPicker, Text, type MemberColor } from "@/ui";

import { saveYouAction, type YouState } from "./actions";
import type { NextStep } from "../next-step";

export type YouFormProps = {
  displayName: string;
  color: MemberColor;
  /** The member's photo, or the Google picture offered to them. */
  photoUrl?: string;
  /** True when `photoUrl` is the Google picture: kept unless changed or removed. */
  offersGooglePhoto: boolean;
  next: NextStep;
};

/** The "you" step's form: name, photo, colour; save, or skip for now (AC-1.4, AC-1.6). */
export function YouForm({ displayName, color, photoUrl, offersGooglePhoto, next }: YouFormProps) {
  const t = useTranslations("setup");
  const photo = useTranslations("photoPicker");
  const colors = useTranslations("colorPicker");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<YouState, FormData>(saveYouAction, null);
  const [name, setName] = useState(displayName);
  const [chosenColor, setChosenColor] = useState<MemberColor>(color);

  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="googlePhoto" value={offersGooglePhoto ? "1" : ""} />
      <Input
        label={t("you.name")}
        name="displayName"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={40}
        required
      />
      <PhotoPicker
        label={t("you.photo")}
        kind="member"
        member={{ name: name || displayName, color: chosenColor }}
        photoUrl={photoUrl}
        name="photo"
        chooseLabel={photo("choose")}
        changeLabel={photo("change")}
        removeLabel={photo("remove")}
        unreadableMessage={photo("unreadable")}
      />
      <ColorPicker
        legend={t("you.color")}
        value={chosenColor}
        onChange={setChosenColor}
        name="color"
        colorName={(n) => colors("colourN", { n })}
      />
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Button type="submit" loading={pending} fullWidth>
          {t("you.save")}
        </Button>
        <Button href={next} variant="ghost" fullWidth>
          {t("skip")}
        </Button>
      </div>
    </form>
  );
}
