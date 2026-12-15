"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, ColorPicker, Input, PhotoPicker, Text, type MemberColor } from "@/ui";

import { updateKidAction, type MemberFormState } from "../actions";

export type KidEditFormProps = {
  memberId: string;
  displayName: string;
  color: MemberColor;
  birthDate: string | null;
  photoUrl?: string;
  today: string;
};

/** Editing a kid: name, birth date, colour and photo (spec 002, AC-3.4). */
export function KidEditForm({
  memberId,
  displayName,
  color,
  birthDate,
  photoUrl,
  today,
}: KidEditFormProps) {
  const t = useTranslations("members");
  const kid = useTranslations("setup.members");
  const photo = useTranslations("photoPicker");
  const colors = useTranslations("colorPicker");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<MemberFormState, FormData>(updateKidAction, null);
  const [name, setName] = useState(displayName);
  const [chosenColor, setChosenColor] = useState<MemberColor>(color);

  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="memberId" value={memberId} />
      <Input
        label={kid("kidName")}
        name="displayName"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={40}
        required
      />
      <Input
        label={kid("kidBirthDate")}
        name="birthDate"
        type="date"
        max={today}
        defaultValue={birthDate ?? ""}
      />
      <ColorPicker
        legend={kid("kidColor")}
        value={chosenColor}
        onChange={setChosenColor}
        name="color"
        colorName={(n) => colors("colourN", { n })}
      />
      <PhotoPicker
        label={kid("kidPhoto")}
        kind="member"
        member={{ name: name || displayName, color: chosenColor }}
        photoUrl={photoUrl}
        name="photo"
        chooseLabel={photo("choose")}
        changeLabel={photo("change")}
        removeLabel={photo("remove")}
        unreadableMessage={photo("unreadable")}
      />
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
    </form>
  );
}
