"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import {
  Button,
  EmojiPicker,
  Input,
  LookPicker,
  PalettePicker,
  PhotoPicker,
  Text,
  toast,
  useDesign,
  type LookId,
  type PaletteId,
} from "@/ui";

import { saveHouseAction, type HouseSettingsState } from "./actions";

export type HouseSettingsFormProps = {
  name: string;
  emoji: string | null;
  palette: PaletteId;
  look: LookId;
  coverUrl?: string;
};

/**
 * The house's name, emoji, colours and cover photo (spec 002, AC-4.1). The
 * colours are its look, or its accent palette in today's design (spec 012,
 * AC-2.1). They show on the whole page as you pick them; leaving without
 * saving puts the saved ones back.
 */
export function HouseSettingsForm({
  name,
  emoji,
  palette,
  look,
  coverUrl,
}: HouseSettingsFormProps) {
  const t = useTranslations("newHouse");
  const own = useTranslations("houseSettings");
  const photo = useTranslations("photoPicker");
  const palettes = useTranslations("palettes");
  const looks = useTranslations("looks");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<HouseSettingsState, FormData>(
    saveHouseAction,
    null,
  );
  const [chosenEmoji, setChosenEmoji] = useState<string | null>(emoji);
  const [chosenPalette, setChosenPalette] = useState<PaletteId>(palette);
  const [chosenLook, setChosenLook] = useState<LookId>(look);
  // <html> has data-look in the new look and data-palette in today's design.
  const inLook = useDesign().kind === "look";
  const attribute = inLook ? "look" : "palette";
  const chosen = inLook ? chosenLook : chosenPalette;
  // The colours the page goes back to on leaving: the saved ones.
  const saved = useRef<{ look: string; palette: string }>({ look, palette });

  useEffect(() => {
    document.documentElement.dataset[attribute] = chosen;
  }, [attribute, chosen]);
  useEffect(
    () => () => {
      // Gone if the page has moved to the other design meanwhile (the release switch).
      const { dataset } = document.documentElement;
      if (dataset[attribute]) dataset[attribute] = saved.current[attribute];
    },
    [attribute],
  );
  useEffect(() => {
    if (state && "saved" in state) {
      saved.current = {
        look: state.look ?? saved.current.look,
        palette: state.palette ?? saved.current.palette,
      };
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
      {inLook ? (
        <LookPicker
          legend={t("look")}
          value={chosenLook}
          onChange={setChosenLook}
          name="look"
          lookName={(id) => looks(id)}
        />
      ) : (
        <PalettePicker
          legend={t("palette")}
          value={chosenPalette}
          onChange={setChosenPalette}
          name="accentPalette"
          paletteName={(id) => palettes(id)}
        />
      )}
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
