"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  categoryColors,
  ColorPicker,
  EmojiPicker,
  LookPicker,
  PalettePicker,
  Steps,
  type CategoryColor,
  type LookId,
  type MemberColor,
  type PaletteId,
} from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** ColorPicker: the 12 member colours, and the 24 category colours with some taken. */
export function ColorPickerSection() {
  const t = useTranslations("gallery");
  const [color, setColor] = useState<MemberColor>(6);
  const [categoryColor, setCategoryColor] = useState<CategoryColor>(15);
  return (
    <GallerySection code="ColorPicker" name={t("components.colorPicker")}>
      <GalleryRow label={t("rows.choose")}>
        <ColorPicker
          legend={t("samples.yourColour")}
          value={color}
          onChange={setColor}
          colorName={(n) => t("samples.colourN", { n })}
        />
      </GalleryRow>
      <GalleryRow label={t("rows.categoryColours")}>
        <ColorPicker
          legend={t("samples.yourColour")}
          value={categoryColor}
          onChange={setCategoryColor}
          colorName={(n) => t("samples.colourN", { n })}
          colors={categoryColors}
          taken={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]}
          takenName={(n) => t("samples.colourTaken", { n })}
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** PalettePicker: the 6 accent palettes, each in its own colour. */
export function PalettePickerSection() {
  const t = useTranslations("gallery");
  const [palette, setPalette] = useState<PaletteId>("teal");
  return (
    <GallerySection code="PalettePicker" name={t("components.palettePicker")}>
      <GalleryRow label={t("rows.choose")}>
        <PalettePicker
          legend={t("samples.houseColour")}
          value={palette}
          onChange={setPalette}
          paletteName={(id) => t(`switches.palettes.${id}`)}
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** LookPicker: the 2 looks, each drawn in its own colours. */
export function LookPickerSection() {
  const t = useTranslations("gallery");
  const [look, setLook] = useState<LookId>("ocean");
  return (
    <GallerySection code="LookPicker" name={t("components.lookPicker")}>
      <GalleryRow label={t("rows.choose")}>
        <LookPicker
          legend={t("samples.houseColours")}
          value={look}
          onChange={setLook}
          lookName={(id) => t(`switches.looks.${id}`)}
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** EmojiPicker: none, the suggestions, or any emoji typed. */
export function EmojiPickerSection() {
  const t = useTranslations("gallery");
  const [emoji, setEmoji] = useState<string | null>("🏡");
  return (
    <GallerySection code="EmojiPicker" name={t("components.emojiPicker")}>
      <GalleryRow label={t("rows.choose")}>
        <EmojiPicker
          legend={t("samples.houseEmoji")}
          value={emoji}
          onChange={setEmoji}
          noneLabel={t("samples.noEmoji")}
          otherLabel={t("samples.otherEmoji")}
          invalidMessage={t("samples.oneEmoji")}
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** Steps: first, middle and last of three. */
export function StepsSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="Steps" name={t("components.steps")}>
      <GalleryRow label={t("rows.guided")}>
        <div className="flex w-full flex-col gap-4">
          {[1, 2, 3].map((current) => (
            <Steps
              key={current}
              current={current}
              total={3}
              label={t("samples.stepOf", { current, total: 3 })}
            />
          ))}
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
