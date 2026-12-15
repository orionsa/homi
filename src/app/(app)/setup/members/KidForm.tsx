"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, ColorPicker, Input, PhotoPicker, Plus, Text, toast, type MemberColor } from "@/ui";

import { addKidAction, type KidState } from "./actions";

/**
 * Adding a kid (spec 002, AC-3.4, AC-1.5): name, optional birth date, colour
 * and photo. Kids never sign in. After each kid the form starts again empty,
 * or, with `doneHref` (the members screen), goes there.
 */
export function KidForm({
  suggestedColor,
  today,
  doneHref,
}: {
  suggestedColor: MemberColor;
  today: string;
  doneHref?: string;
}) {
  const [round, setRound] = useState(0);
  const router = useRouter();
  const onAdded = useCallback(() => {
    if (doneHref) router.push(doneHref);
    else setRound((value) => value + 1);
  }, [doneHref, router]);
  return (
    <KidFormRound key={round} suggestedColor={suggestedColor} today={today} onAdded={onAdded} />
  );
}

function KidFormRound({
  suggestedColor,
  today,
  onAdded,
}: {
  suggestedColor: MemberColor;
  today: string;
  onAdded: () => void;
}) {
  const t = useTranslations("setup.members");
  const photo = useTranslations("photoPicker");
  const colors = useTranslations("colorPicker");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<KidState, FormData>(addKidAction, null);
  const [name, setName] = useState("");
  const [color, setColor] = useState<MemberColor>(suggestedColor);

  useEffect(() => {
    if (state && "added" in state) {
      toast({ message: t("kidAdded", { name: state.added }), tone: "success" });
      onAdded();
    }
  }, [state, t, onAdded]);

  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-4"
    >
      <Input
        label={t("kidName")}
        name="displayName"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={40}
        required
      />
      <Input label={t("kidBirthDate")} name="birthDate" type="date" max={today} />
      <ColorPicker
        legend={t("kidColor")}
        value={color}
        onChange={setColor}
        name="color"
        colorName={(n) => colors("colourN", { n })}
      />
      <PhotoPicker
        label={t("kidPhoto")}
        kind="member"
        member={{ name: name || "?", color }}
        name="photo"
        chooseLabel={photo("choose")}
        changeLabel={photo("change")}
        removeLabel={photo("remove")}
        unreadableMessage={photo("unreadable")}
      />
      {state && "error" in state ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button type="submit" variant="secondary" icon={Plus} loading={pending}>
        {t("addKid")}
      </Button>
    </form>
  );
}
