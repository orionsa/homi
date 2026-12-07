"use client";

import { useTranslations } from "next-intl";

import { ChecklistCard, PhotoPicker } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { photoPerson, sampleMembers, samplePhoto } from "./sample-people";

/** PhotoPicker: a member's photo (without and with one) and a cover photo. */
export function PhotoPickerSection() {
  const t = useTranslations("gallery");
  const [dana] = sampleMembers;
  const labels = {
    chooseLabel: t("samples.choosePhoto"),
    changeLabel: t("samples.changePhoto"),
    removeLabel: t("samples.removePhoto"),
    unreadableMessage: t("samples.unreadablePhoto"),
  };
  return (
    <GallerySection code="PhotoPicker" name={t("components.photoPicker")}>
      <GalleryRow label={t("rows.memberPhoto")}>
        <div className="flex w-full flex-col gap-4">
          <PhotoPicker
            label={t("samples.yourPhoto")}
            kind="member"
            member={dana!}
            name="gallery-member-photo"
            {...labels}
          />
          <PhotoPicker
            label={t("samples.yourPhoto")}
            kind="member"
            member={photoPerson}
            photoUrl={samplePhoto}
            {...labels}
          />
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.coverPhoto")}>
        <div className="flex w-full flex-col gap-4">
          <PhotoPicker
            label={t("samples.coverPhoto")}
            kind="cover"
            name="gallery-cover"
            {...labels}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** ChecklistCard: the setup steps still to do. */
export function ChecklistCardSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="ChecklistCard" name={t("components.checklistCard")}>
      <GalleryRow label={t("rows.checklist")}>
        <div className="w-full">
          <ChecklistCard
            title={t("samples.checklistTitle")}
            steps={[
              { key: "you", label: t("samples.checklistYou"), href: "#gallery-top" },
              { key: "members", label: t("samples.checklistMembers"), href: "#gallery-top" },
            ]}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
