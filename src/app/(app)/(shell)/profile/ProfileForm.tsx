"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, ColorPicker, Input, PhotoPicker, Text, toast, type MemberColor } from "@/ui";

import { saveProfileAction, type ProfileState } from "./actions";

export type ProfileFormProps = {
  displayName: string;
  color: MemberColor;
  photoUrl?: string;
};

/** The member's own name, photo and colour (spec 002, AC-4.2). */
export function ProfileForm({ displayName, color, photoUrl }: ProfileFormProps) {
  const t = useTranslations("profile");
  const you = useTranslations("setup.you");
  const photo = useTranslations("photoPicker");
  const colors = useTranslations("colorPicker");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfileAction, null);
  const [name, setName] = useState(displayName);
  const [chosenColor, setChosenColor] = useState<MemberColor>(color);

  useEffect(() => {
    if (state && "saved" in state) toast({ message: t("saved"), tone: "success" });
  }, [state, t]);

  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-6"
    >
      <Input
        label={you("name")}
        name="displayName"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={40}
        required
      />
      <PhotoPicker
        label={you("photo")}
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
        legend={you("color")}
        value={chosenColor}
        onChange={setChosenColor}
        name="color"
        colorName={(n) => colors("colourN", { n })}
      />
      {state && "error" in state ? (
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
