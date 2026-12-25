"use client";

import { useTranslations } from "next-intl";

import { ChecklistCard, CoverPhoto, MemberRow, memberLabels, PhotoPicker, RowList } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { photoPerson, sampleCover, sampleMembers, samplePhoto } from "./sample-people";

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

/** MemberRow: a members list, two rows that open a member and one plain row. */
/** Two people share a first name (spec 006, AC-4.1); the third doesn't. */
const labelPeople = [
  { id: "p1", displayName: "דנה כהן", color: 6 },
  { id: "p2", displayName: "דנה לוי", color: 3 },
  { id: "p3", displayName: "Sam Lee", color: 9 },
] as const;

export function MemberRowSection() {
  const t = useTranslations("gallery");
  const [dana, sam, noa] = sampleMembers;
  const labels = memberLabels(labelPeople);
  return (
    <GallerySection code="MemberRow" name={t("components.memberRow")}>
      <GalleryRow label={t("rows.memberList")}>
        <RowList lines={false}>
          <li>
            <MemberRow {...dana!} detail={t("samples.roleAdmin")} href="#gallery-top" />
          </li>
          <li>
            <MemberRow {...noa!} detail={t("samples.roleKid")} href="#gallery-top" />
          </li>
          <li>
            <MemberRow {...sam!} detail={t("samples.roleAdult")} />
          </li>
        </RowList>
      </GalleryRow>
      <GalleryRow label={t("rows.memberLabels")}>
        <div className="w-full" data-testid="member-labels-sample">
          <RowList lines={false}>
            {labelPeople.map((person) => (
              <li key={person.id}>
                <MemberRow
                  name={person.displayName}
                  label={labels.get(person.id)}
                  color={person.color}
                  detail={t("samples.roleAdult")}
                />
              </li>
            ))}
          </RowList>
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** CoverPhoto: a house's cover across the top of a card. */
export function CoverPhotoSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="CoverPhoto" name={t("components.coverPhoto")}>
      <GalleryRow label={t("rows.coverPhoto")}>
        <div className="w-full max-w-sm">
          <CoverPhoto src={sampleCover} />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
