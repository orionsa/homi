"use client";

import { useTranslations } from "next-intl";

import { Avatar, AvatarStack, type AvatarSize } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { colourPeople, photoPerson, sampleMembers, samplePhoto } from "./sample-people";

const sizes: AvatarSize[] = ["sm", "md", "lg"];

/** Avatar: initials in Hebrew and English, sizes, a photo, every member colour, and a stack. */
export function AvatarSection() {
  const t = useTranslations("gallery");
  const [dana, sam] = sampleMembers;
  return (
    <GallerySection code="Avatar" name={t("components.avatar")}>
      <GalleryRow label={t("rows.initials")}>
        {sizes.map((size) => (
          <Avatar key={`dana-${size}`} name={dana!.name} color={dana!.color} size={size} />
        ))}
        {sizes.map((size) => (
          <Avatar key={`sam-${size}`} name={sam!.name} color={sam!.color} size={size} />
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.photo")}>
        {sizes.map((size) => (
          <Avatar
            key={size}
            name={photoPerson.name}
            color={photoPerson.color}
            photoUrl={samplePhoto}
            size={size}
          />
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.memberColors")}>
        {colourPeople.map((person) => (
          <Avatar key={person.color} name={person.name} color={person.color} />
        ))}
      </GalleryRow>
      <GalleryRow label={t("rows.stack")}>
        <AvatarStack members={sampleMembers} max={3} />
      </GalleryRow>
    </GallerySection>
  );
}
