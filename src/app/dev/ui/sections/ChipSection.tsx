"use client";

import { useTranslations } from "next-intl";

import { Chip, ListChecks, toast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { colourPeople, sampleMembers } from "./sample-people";

/** Chip: every tone (including the money statuses' info and estimate), selected or not, with an icon, removable, and the 12 member colours. */
export function ChipSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const money = useTranslations("money");
  const dana = sampleMembers[0]!;
  return (
    <GallerySection code="Chip" name={t("components.chip")}>
      <GalleryRow label={t("rows.tones")}>
        <Chip tone="neutral">{t("samples.draft")}</Chip>
        <Chip tone="accent">{t("samples.new")}</Chip>
        <Chip tone="success">{demo("done")}</Chip>
        <Chip tone="warning">{t("samples.dueSoon")}</Chip>
        <Chip tone="danger">{t("samples.overdue")}</Chip>
        <Chip tone="info">{money("status.expected")}</Chip>
        <Chip tone="estimate">{money("status.estimate")}</Chip>
      </GalleryRow>
      <GalleryRow label={t("rows.selected")}>
        <Chip selected>{t("samples.thisWeek")}</Chip>
        <Chip>{t("samples.mine")}</Chip>
      </GalleryRow>
      <GalleryRow label={t("rows.withIcon")}>
        <Chip icon={ListChecks}>{t("samples.tasks")}</Chip>
      </GalleryRow>
      <GalleryRow label={t("rows.removable")}>
        <Chip
          memberColor={dana.color}
          onRemove={() => toast({ message: t("samples.tagRemoved") })}
          removeLabel={t("samples.removeMember", { name: dana.name })}
        >
          {dana.name}
        </Chip>
      </GalleryRow>
      <GalleryRow label={t("rows.memberColors")}>
        {colourPeople.map((person) => (
          <Chip key={person.color} memberColor={person.color}>
            {person.name}
          </Chip>
        ))}
      </GalleryRow>
    </GallerySection>
  );
}
