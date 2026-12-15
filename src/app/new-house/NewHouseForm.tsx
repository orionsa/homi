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
  Steps,
  Text,
  type PaletteId,
} from "@/ui";

import { createHouseAction, type NewHouseState } from "./actions";

/**
 * The house step's form: name, emoji, colour (shown on the whole page as you
 * pick it, AC-1.3) and cover photo.
 */
/** `totalSteps`: 3, or 4 with "Money basics" (spec 003). */
export function NewHouseForm({ totalSteps }: { totalSteps: number }) {
  const t = useTranslations("newHouse");
  const photo = useTranslations("photoPicker");
  const palettes = useTranslations("palettes");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<NewHouseState, FormData>(createHouseAction, null);
  const [emoji, setEmoji] = useState<string | null>("🏠");
  const [palette, setPalette] = useState<PaletteId>("teal");

  // Sent and not refused: the house is being created with the chosen colour,
  // so leaving the page keeps it. An answer (only ever an error, since
  // success moves on to the next step) means it wasn't.
  const sent = useRef(false);
  useEffect(() => {
    sent.current = false;
  }, [state]);

  // The whole page takes the chosen colour at once; back to the page's own on
  // leaving without creating the house. After creating it, the app already
  // has the house's colour from the server: putting the old one back would
  // hide it until a reload.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.dataset.palette;
    html.dataset.palette = palette;
    return () => {
      if (before && !sent.current) html.dataset.palette = before;
    };
  }, [palette]);

  return (
    <form
      action={action}
      onSubmit={(event) => {
        sent.current = true;
        sendKeepingValues(event, action);
      }}
      className="flex flex-col gap-6"
    >
      <Steps current={1} total={totalSteps} label={t("steps", { current: 1, total: totalSteps })} />
      <Text variant="title" as="h1">
        {t("title")}
      </Text>
      <Input
        label={t("name")}
        hint={t("nameHint")}
        name="name"
        maxLength={60}
        required
        error={state?.error === "nameRequired" ? t("nameRequired") : undefined}
      />
      <EmojiPicker
        legend={t("emoji")}
        value={emoji}
        onChange={setEmoji}
        name="emoji"
        noneLabel={t("noEmoji")}
        otherLabel={t("otherEmoji")}
        invalidMessage={t("oneEmoji")}
      />
      <PalettePicker
        legend={t("palette")}
        value={palette}
        onChange={setPalette}
        name="accentPalette"
        paletteName={(id) => palettes(id)}
      />
      <PhotoPicker
        label={t("cover")}
        kind="cover"
        name="cover"
        chooseLabel={photo("choose")}
        changeLabel={photo("change")}
        removeLabel={photo("remove")}
        unreadableMessage={photo("unreadable")}
      />
      {state?.error && state.error !== "nameRequired" ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("submit")}
      </Button>
    </form>
  );
}
