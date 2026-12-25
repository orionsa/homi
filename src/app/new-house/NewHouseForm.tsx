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
  Steps,
  Text,
  useDesign,
  type LookId,
  type PaletteId,
} from "@/ui";

import { createHouseAction, type NewHouseState } from "./actions";

/**
 * The house step's form: name, emoji, colours (shown on the whole page as you
 * pick them, AC-1.3) and cover photo. The colours are the house's look, or its
 * accent palette in today's design (spec 012, AC-2.3).
 */
/** `totalSteps`: 3, or 4 with "Money basics" (spec 003). */
export function NewHouseForm({ totalSteps }: { totalSteps: number }) {
  const t = useTranslations("newHouse");
  const photo = useTranslations("photoPicker");
  const palettes = useTranslations("palettes");
  const looks = useTranslations("looks");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<NewHouseState, FormData>(createHouseAction, null);
  const [emoji, setEmoji] = useState<string | null>("🏠");
  const [palette, setPalette] = useState<PaletteId>("teal");
  const [look, setLook] = useState<LookId>("ocean");
  // <html> has data-look in the new look and data-palette in today's design.
  const inLook = useDesign().kind === "look";
  const attribute = inLook ? "look" : "palette";
  const chosen = inLook ? look : palette;

  // Sent and not refused: the house is being created with the chosen colours,
  // so leaving the page keeps it. An answer (only ever an error, since
  // success moves on to the next step) means it wasn't.
  const sent = useRef(false);
  useEffect(() => {
    sent.current = false;
  }, [state]);

  // The whole page takes the chosen colours at once; back to the page's own on
  // leaving without creating the house. After creating it, the app already
  // has the house's colours from the server: putting the old ones back would
  // hide them until a reload.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.dataset[attribute];
    html.dataset[attribute] = chosen;
    return () => {
      // Gone if the page has moved to the other design meanwhile (the release switch).
      if (before && !sent.current && html.dataset[attribute]) html.dataset[attribute] = before;
    };
  }, [attribute, chosen]);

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
      {inLook ? (
        <LookPicker
          legend={t("look")}
          value={look}
          onChange={setLook}
          name="look"
          lookName={(id) => looks(id)}
        />
      ) : (
        <PalettePicker
          legend={t("palette")}
          value={palette}
          onChange={setPalette}
          name="accentPalette"
          paletteName={(id) => palettes(id)}
        />
      )}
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
