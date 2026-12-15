"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { EventRow, PhotoGrid, TaskRow, toast, type GridPhoto } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { samplePhoto, sampleMembers } from "./sample-people";

// Spec 007, T003: the task row and the photo grid; T012: the event row. Sample data only.

/** TaskRow: open, waiting, accepted, overdue, declined, done and cancelled. */
export function TaskRowSection() {
  const t = useTranslations("gallery");
  const tasks = useTranslations("tasks");
  const [dana, sam] = sampleMembers;
  // A sample: the app uses memberLabels (the first name, or the full name when it repeats).
  const person = (member: (typeof sampleMembers)[number]) => ({
    ...member,
    label: member.name.split(" ")[0]!,
  });
  const common = { openLabel: tasks("row.open"), href: "#gallery-TaskRow" };
  return (
    <GallerySection code="TaskRow" name={t("components.taskRow")}>
      <GalleryRow label={t("rows.taskRows")}>
        <ul className="flex w-full flex-col">
          <li>
            <TaskRow
              {...common}
              title={t("samples.fixSink")}
              type="todo"
              typeLabel={tasks("type.todo")}
              when={t("samples.dueThursday")}
              marks={[{ label: tasks("row.declinedBy", { name: "Sam" }), tone: "neutral" }]}
            />
          </li>
          <li>
            <TaskRow
              {...common}
              title={t("samples.dentist")}
              type="appointment"
              typeLabel={tasks("type.appointment")}
              when={t("samples.dentistWhen")}
              assignee={person(sam!)}
              forWhom={t("samples.forNoam")}
              marks={[{ label: tasks("row.waitingFor", { name: "Sam" }), tone: "info" }]}
            />
          </li>
          <li>
            <TaskRow
              {...common}
              title={t("samples.bookHotel")}
              type="todo"
              typeLabel={tasks("type.todo")}
              assignee={person(dana!)}
              forWhom={t("samples.forAll")}
              eventName={t("samples.vacation")}
            />
          </li>
          <li>
            <TaskRow
              {...common}
              title={t("samples.trash")}
              type="todo"
              typeLabel={tasks("type.todo")}
              when={t("samples.dueYesterday")}
              assignee={person(dana!)}
              marks={[{ label: tasks("row.overdue"), tone: "warning" }]}
            />
          </li>
          <li>
            <TaskRow
              {...common}
              title={t("samples.fixSink")}
              type="todo"
              typeLabel={tasks("type.todo")}
              when={t("samples.doneWhen")}
              assignee={person(sam!)}
              faded
            />
          </li>
          <li>
            <TaskRow
              {...common}
              title={t("samples.dentist")}
              type="appointment"
              typeLabel={tasks("type.appointment")}
              when={t("samples.dentistWhen")}
              marks={[{ label: tasks("row.cancelled"), tone: "neutral" }]}
              faded
            />
          </li>
        </ul>
      </GalleryRow>
    </GallerySection>
  );
}

/** PhotoGrid: with remove buttons and an "Add photo" tile, and read-only. */
export function PhotoGridSection() {
  const t = useTranslations("gallery");
  const photos = useTranslations("tasks.photos");
  const sample = (count: number): GridPhoto[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `sample-${index}`,
      url: samplePhoto,
      label: photos("photo", { number: index + 1, count }),
      removeLabel: photos("remove", { number: index + 1 }),
    }));
  const [editable, setEditable] = useState(() => sample(2));
  return (
    <GallerySection code="PhotoGrid" name={t("components.photoGrid")}>
      <GalleryRow label={t("rows.photoGrid")}>
        <div className="w-full">
          <PhotoGrid
            photos={editable}
            onRemove={(id) => setEditable((current) => current.filter((photo) => photo.id !== id))}
            // In the app this opens the camera or the phone's photos.
            add={{ label: photos("add"), onAdd: () => toast({ message: photos("add") }) }}
            closeLabel={photos("close")}
          />
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.photoGridReadOnly")}>
        <div className="w-full">
          <PhotoGrid photos={sample(1)} closeLabel={photos("close")} />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** EventRow: a range of days with its place and people, a time slot, and all day. */
export function EventRowSection() {
  const t = useTranslations("gallery");
  return (
    <GallerySection code="EventRow" name={t("components.eventRow")}>
      <GalleryRow label={t("rows.eventRows")}>
        <ul className="flex w-full flex-col">
          <li>
            <EventRow
              title={t("samples.vacation")}
              when={t("samples.vacationWhen")}
              location={t("samples.hotel")}
              participants={t("samples.vacationPeople")}
              href="#gallery-EventRow"
            />
          </li>
          <li>
            <EventRow
              title={t("samples.parentsMeeting")}
              when={t("samples.meetingWhen")}
              location={t("samples.schoolHall")}
              href="#gallery-EventRow"
            />
          </li>
          <li>
            <EventRow
              title={t("samples.sportsDay")}
              when={t("samples.sportsDayWhen")}
              href="#gallery-EventRow"
            />
          </li>
        </ul>
      </GalleryRow>
    </GallerySection>
  );
}
