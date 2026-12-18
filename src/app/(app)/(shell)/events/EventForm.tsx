"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input, SegmentedControl, TextArea, toast } from "@/ui";

import { TaskErrorText } from "../tasks/TaskError";
import { saveEventAction, type EventFormState } from "./actions";
import { ParticipantsPicker, type PickerMember } from "./ParticipantsPicker";
import { ReminderField, type ReminderChoice } from "../tasks/ReminderField";

export type EventKindChoice = "slot" | "all_day" | "days";

export type EventFormValues = {
  kind: EventKindChoice;
  title: string;
  /** A time slot's date, start and end on the house's clocks; "" for none. */
  date: string;
  startTime: string;
  endTime: string;
  /** All day: its date. */
  allDayDate: string;
  /** Several days: the first and last. */
  startOn: string;
  endOn: string;
  location: string;
  note: string;
  participants: string[];
  guests: string[];
  /** Spec 008 (AC-4.3): its reminder; a new event's starts from the house's default. */
  reminder: ReminderChoice;
};

type Missing = "title" | "date" | "start" | "allDay" | "days";

/**
 * An event's form (spec 007, AC-6.1, AC-6.2, AC-6.6): its name, its kind
 * (a time slot, all day or several days) with that kind's dates and times,
 * its place, who takes part (members and guests) and a note. Each kind's
 * fields are only hidden when another is chosen, never removed, so nothing
 * typed is lost. The server checks everything again (an end before the
 * start: `bad-times`).
 */
export function EventForm({
  eventId,
  members,
  values,
  back,
  reminders = false,
}: {
  /** The event being changed; none when adding one. */
  eventId?: string;
  members: readonly PickerMember[];
  values: EventFormValues;
  /** Where Back and a saved edit go (a same-site path). */
  back: string;
  /** Spec 008 (AC-4.3): "Reminder" is offered once notifications are released. */
  reminders?: boolean;
}) {
  const t = useTranslations("events.form");
  const kinds = useTranslations("events.kind");
  const router = useRouter();
  const [state, action, pending] = useActionState<EventFormState, FormData>(saveEventAction, null);
  const [kind, setKind] = useState<EventKindChoice>(values.kind);
  const [missing, setMissing] = useState<Missing | null>(null);
  const [reminder, setReminder] = useState<ReminderChoice>(values.reminder);

  // Each saved result is handled once (the effect runs again when the page refreshes).
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t(state.done), tone: "success" });
      router.push(state.to);
    }
  }, [state, router, t]);

  function checkBeforeSending(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const filled = (name: string) => String(data.get(name) ?? "").trim() !== "";
    let found: Missing | null = null;
    if (!filled("title")) found = "title";
    else if (kind === "slot" && !filled("date")) found = "date";
    else if (kind === "slot" && !filled("startTime")) found = "start";
    else if (kind === "all_day" && !filled("allDayDate")) found = "allDay";
    else if (kind === "days" && (!filled("startOn") || !filled("endOn"))) found = "days";
    setMissing(found);
    if (found) {
      event.preventDefault();
      return;
    }
    sendKeepingValues(event, action);
  }

  const error = state && "error" in state ? state.error : null;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      {eventId ? <input type="hidden" name="eventId" value={eventId} /> : null}
      <input type="hidden" name="back" value={back} />
      <Input
        label={t("title")}
        name="title"
        defaultValue={values.title}
        maxLength={100}
        required
        autoFocus={!eventId}
        error={missing === "title" ? t("titleMissing") : undefined}
      />
      <SegmentedControl
        legend={t("kind")}
        name="kind"
        options={[
          { value: "slot", label: kinds("slot") },
          { value: "all_day", label: kinds("all_day") },
          { value: "days", label: kinds("days") },
        ]}
        value={kind}
        onChange={(chosen) => {
          setKind(chosen);
          setMissing(null);
        }}
      />
      <div hidden={kind !== "slot"} className="flex flex-col gap-6">
        <Input
          label={t("date")}
          type="date"
          name="date"
          defaultValue={values.date}
          error={missing === "date" ? t("dateMissing") : undefined}
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t("startTime")}
            type="time"
            name="startTime"
            dir="ltr"
            defaultValue={values.startTime}
            error={missing === "start" ? t("startMissing") : undefined}
          />
          <Input
            label={t("endTime")}
            type="time"
            name="endTime"
            dir="ltr"
            defaultValue={values.endTime}
          />
        </div>
      </div>
      <div hidden={kind !== "all_day"}>
        <Input
          label={t("date")}
          type="date"
          name="allDayDate"
          defaultValue={values.allDayDate}
          error={missing === "allDay" ? t("dateMissing") : undefined}
        />
      </div>
      <div hidden={kind !== "days"} className="grid grid-cols-2 gap-3">
        <Input
          label={t("startOn")}
          type="date"
          name="startOn"
          defaultValue={values.startOn}
          error={missing === "days" ? t("daysMissing") : undefined}
        />
        <Input label={t("endOn")} type="date" name="endOn" defaultValue={values.endOn} />
      </div>
      {reminders ? (
        <ReminderField of="event" timed={kind === "slot"} value={reminder} onChange={setReminder} />
      ) : null}
      <Input label={t("location")} name="location" defaultValue={values.location} maxLength={200} />
      <ParticipantsPicker
        members={members}
        participants={values.participants}
        guests={values.guests}
      />
      <TextArea label={t("note")} name="note" defaultValue={values.note} maxLength={2000} />

      <TaskErrorText error={error} />
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
    </form>
  );
}
