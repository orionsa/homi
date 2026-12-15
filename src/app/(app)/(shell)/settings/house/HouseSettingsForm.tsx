"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import {
  Button,
  EmojiPicker,
  Input,
  PalettePicker,
  PhotoPicker,
  Text,
  toast,
  type PaletteId,
} from "@/ui";

import { saveHouseAction, type HouseSettingsState } from "./actions";

export type HouseSettingsFormProps = {
  name: string;
  emoji: string | null;
  palette: PaletteId;
  coverUrl?: string;
};

/**
 * The house's name, emoji, colour and cover photo (spec 002, AC-4.1). The
 * colour shows on the whole page as you pick it; leaving without saving puts
 * the saved one back.
 */
export function HouseSettingsForm({ name, emoji, palette, coverUrl }: HouseSettingsFormProps) {
  const t = useTranslations("newHouse");
  const own = useTranslations("houseSettings");
  const photo = useTranslations("photoPicker");
  const palettes = useTranslations("palettes");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<HouseSettingsState, FormData>(
    saveHouseAction,
    null,
  );
  const [chosenEmoji, setChosenEmoji] = useState<string | null>(emoji);
  const [chosenPalette, setChosenPalette] = useState<PaletteId>(palette);
  // The palette the page goes back to on leaving: the saved one.
  const savedPalette = useRef<string>(palette);

  useEffect(() => {
    document.documentElement.dataset.palette = chosenPalette;
  }, [chosenPalette]);
  useEffect(
    () => () => {
      document.documentElement.dataset.palette = savedPalette.current;
    },
    [],
  );
  useEffect(() => {
    if (state && "saved" in state) {
      savedPalette.current = state.palette;
      toast({ message: own("saved"), tone: "success" });
    }
  }, [state, own]);

  const error = state && "error" in state ? state.error : null;
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-6"
    >
      <Input
        label={t("name")}
        name="name"
        defaultValue={name}
        maxLength={60}
        required
        error={error === "nameRequired" ? t("nameRequired") : undefined}
      />
      <EmojiPicker
        legend={t("emoji")}
        value={chosenEmoji}
        onChange={setChosenEmoji}
        name="emoji"
        noneLabel={t("noEmoji")}
        otherLabel={t("otherEmoji")}
        invalidMessage={t("oneEmoji")}
      />
      <PalettePicker
        legend={t("palette")}
        value={chosenPalette}
        onChange={setChosenPalette}
        name="accentPalette"
        paletteName={(id) => palettes(id)}
      />
      <PhotoPicker
        label={t("cover")}
        kind="cover"
        name="cover"
        photoUrl={coverUrl}
        chooseLabel={photo("choose")}
        changeLabel={photo("change")}
        removeLabel={photo("remove")}
        unreadableMessage={photo("unreadable")}
      />
      {error && error !== "nameRequired" ? (
        <div role="alert">
          <Text tone="danger">{errors(error)}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {own("save")}
      </Button>
    </form>
  );
}
