"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import {
  Button,
  Checkbox,
  Dialog,
  Input,
  SegmentedControl,
  Select,
  Text,
  TextArea,
  toast,
  UserText,
} from "@/ui";

import type { SeriesScope } from "@/modules/tasks";

import { saveTaskAction, type TaskFormState } from "./actions";
import { parseRepeatChoice, type RepeatChoice } from "./repeat-form";
import { ReminderField, type ReminderChoice } from "./ReminderField";
import { RepeatFields, type RepeatProblem } from "./RepeatFields";
import { ScopeDialog } from "./ScopeDialog";
import { TaskErrorText } from "./TaskError";

export type TaskFormValues = {
  type: "todo" | "appointment";
  title: string;
  /** A to-do's due date; "" for none. */
  dueOn: string;
  /** An appointment's date, start and end on the house's clocks, and place; "" for none. */
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  /** "" for nobody. */
  assigneeId: string;
  description: string;
  forWhom: string[];
  /** Spec 008 (AC-4.1): its reminder; a new task's starts from the house's default. */
  reminder: ReminderChoice;
};

export type TaskFormProps = {
  /** The task being changed; none when adding one. */
  taskId?: string;
  /** Its status as the person saw it, sent with a change of assignee (research R3). */
  seenStatus?: string;
  /** Who can do it: the person ("Me"), then the house's other adults; "Nobody" is added first. */
  assignees: readonly { id: string; name: string }[];
  /** Who it can be for: every active member, kids included. */
  members: readonly { id: string; name: string }[];
  values: TaskFormValues;
  /** Where to go after saving (a same-site path). */
  back: string;
  /** Show "More details" open from the start (editing). */
  detailsOpen?: boolean;
  /** Added from an event's page (`?event=`, AC-6.3): the task is linked to it. */
  event?: { id: string; title: string };
  /**
   * Editing an occurrence of a repeating task (AC-9.6): its series' rule and
   * turns. Saving asks "Just this one" or "From now on". A one-off task being
   * edited has no Repeat section.
   */
  repeating?: { choice: RepeatChoice; rotation: string[]; occursOn: string };
  /** Spec 008 (AC-4.1): "Reminder" is offered once notifications are released. */
  reminders?: boolean;
};

/**
 * A task's form (spec 007, AC-1.1, AC-1.5, AC-1.9; research R11).
 *
 * Quick add first: the title (focused), the type, the date (and for an
 * appointment its times and place, AC-3.1) and who does it, then Save, so a
 * to-do is saved in a few seconds. "More details" opens the rest on the same
 * page: who it's for and a description. The details are only hidden while
 * closed, never removed, so nothing typed is lost.
 *
 * Changing an appointment into a to-do drops its times and place, so the
 * form asks first (AC-3.3); the server refuses it without that answer too.
 */
export function TaskForm({
  taskId,
  seenStatus,
  assignees,
  members,
  values,
  back,
  detailsOpen = false,
  event,
  repeating,
  reminders = false,
}: TaskFormProps) {
  const t = useTranslations("tasks.form");
  const types = useTranslations("tasks.type");
  const router = useRouter();
  const [state, action, pending] = useActionState<TaskFormState, FormData>(saveTaskAction, null);
  const [open, setOpen] = useState(detailsOpen);
  const [forWhom, setForWhom] = useState<string[]>(values.forWhom);
  const [titleMissing, setTitleMissing] = useState(false);
  const [type, setType] = useState(values.type);
  const [dated, setDated] = useState(Boolean(values.dueOn || values.date));
  const [reminder, setReminder] = useState<ReminderChoice>(values.reminder);
  const [whenMissing, setWhenMissing] = useState<"date" | "start" | null>(null);
  const [askDrop, setAskDrop] = useState(false);
  const [dropConfirmed, setDropConfirmed] = useState(false);
  const [repeatProblem, setRepeatProblem] = useState<RepeatProblem>(null);
  const [takingTurns, setTakingTurns] = useState(false);
  const [askScope, setAskScope] = useState<SeriesScope | "any" | null>(null);
  const [scope, setScope] = useState<SeriesScope | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Each saved result is handled once: the effect runs again when the page
  // refreshes, and must not show the message twice.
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
    const title = String(data.get("title") ?? "").trim();
    setTitleMissing(title === "");
    let missing: "date" | "start" | null = null;
    if (type === "appointment") {
      if (!data.get("date")) missing = "date";
      else if (!data.get("startTime")) missing = "start";
    }
    setWhenMissing(missing);
    const problem = repeatProblemOf(data);
    setRepeatProblem(problem);
    if (problem && !open) setOpen(true);
    if (title === "" || missing || problem) {
      event.preventDefault();
      return;
    }
    // An appointment becoming a to-do: ask before its time and place go.
    if (taskId && values.type === "appointment" && type === "todo" && !dropConfirmed) {
      event.preventDefault();
      setAskDrop(true);
      return;
    }
    // An occurrence: "Just this one" or "From now on" (AC-9.6); a new rule or turns only from now on.
    if (repeating && !scope) {
      event.preventDefault();
      setAskScope(scopeAllowed(data, values, repeating));
      return;
    }
    sendKeepingValues(event, action);
  }

  const error = state && "error" in state ? state.error : null;
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={checkBeforeSending}
      className="flex flex-col gap-6"
      noValidate
    >
      {taskId ? <input type="hidden" name="taskId" value={taskId} /> : null}
      {seenStatus ? <input type="hidden" name="seenStatus" value={seenStatus} /> : null}
      <input type="hidden" name="back" value={back} />
      {dropConfirmed ? <input type="hidden" name="confirmDrop" value="yes" /> : null}
      {scope ? <input type="hidden" name="scope" value={scope} /> : null}
      {repeating ? <input type="hidden" name="occursOn" value={repeating.occursOn} /> : null}
      {event ? (
        <>
          <input type="hidden" name="eventId" value={event.id} />
          <Text tone="muted">
            <UserText>{t("inEvent", { name: event.title })}</UserText>
          </Text>
        </>
      ) : null}
      <Input
        label={t("title")}
        name="title"
        defaultValue={values.title}
        maxLength={100}
        required
        autoFocus={!taskId}
        error={titleMissing ? t("titleMissing") : undefined}
        onChange={() => setTitleMissing(false)}
      />
      <SegmentedControl
        legend={t("type")}
        options={[
          { value: "todo", label: types("todo") },
          { value: "appointment", label: types("appointment") },
        ]}
        value={type}
        onChange={(chosen) => {
          setType(chosen);
          setWhenMissing(null);
        }}
        name="type"
      />
      {/* Hidden, never removed, so switching back and forth keeps what was typed. */}
      <div hidden={type !== "todo"}>
        <Input
          label={t("dueOn")}
          type="date"
          name="dueOn"
          defaultValue={values.dueOn || values.date}
          onChange={(event) => setDated(event.target.value !== "")}
        />
      </div>
      <div hidden={type !== "appointment"} className="flex flex-col gap-6">
        <Input
          label={t("date")}
          type="date"
          name="date"
          defaultValue={values.date || values.dueOn}
          error={whenMissing === "date" ? t("dateMissing") : undefined}
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t("startTime")}
            type="time"
            name="startTime"
            dir="ltr"
            defaultValue={values.startTime}
            error={whenMissing === "start" ? t("startMissing") : undefined}
          />
          <Input
            label={t("endTime")}
            type="time"
            name="endTime"
            dir="ltr"
            defaultValue={values.endTime}
          />
        </div>
        <Input
          label={t("location")}
          name="location"
          defaultValue={values.location}
          maxLength={200}
        />
      </div>
      {reminders ? (
        // Only a task with a date has a reminder (AC-4.1): hidden, never removed, otherwise.
        <div hidden={type === "todo" && !dated}>
          <ReminderField
            of="task"
            timed={type === "appointment"}
            value={reminder}
            onChange={setReminder}
          />
        </div>
      ) : null}
      <Select
        label={t("assignee")}
        name="assigneeId"
        defaultValue={values.assigneeId}
        disabled={takingTurns}
        hint={takingTurns ? t("rotationInstead") : undefined}
        options={[
          { value: "", label: t("nobody") },
          ...assignees.map((person) => ({ value: person.id, label: person.name })),
        ]}
      />

      <div>
        <Button
          variant="ghost"
          onClick={() => setOpen((was) => !was)}
          expanded={open}
          controls="task-details"
        >
          {open ? t("fewerDetails") : t("moreDetails")}
        </Button>
      </div>
      <div id="task-details" hidden={!open} className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-start text-label font-medium text-foreground">
            {t("forWhom")}
          </legend>
          {members.map((member) => (
            <Checkbox
              key={member.id}
              label={member.name}
              userText
              checked={forWhom.includes(member.id)}
              onCheckedChange={(checked) =>
                setForWhom((was) =>
                  checked ? [...was, member.id] : was.filter((id) => id !== member.id),
                )
              }
            />
          ))}
          {forWhom.map((id) => (
            <input key={id} type="hidden" name="forWhom" value={id} />
          ))}
        </fieldset>
        <TextArea
          label={t("description")}
          name="description"
          defaultValue={values.description}
          maxLength={2000}
        />
        {!taskId || repeating ? (
          <RepeatFields
            adults={assignees}
            initial={repeating}
            editing={Boolean(taskId)}
            problem={repeatProblem}
            onRotationChange={setTakingTurns}
          />
        ) : null}
      </div>

      <TaskErrorText error={error} />
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
      <Dialog
        open={askDrop}
        onOpenChange={setAskDrop}
        title={t("dropTitle")}
        description={t("dropText")}
        confirmLabel={t("dropConfirm")}
        cancelLabel={t("dropCancel")}
        onConfirm={() => {
          setDropConfirmed(true);
          // Sent once the hidden answer is on the form.
          setTimeout(() => formRef.current?.requestSubmit(), 0);
        }}
      />
      <ScopeDialog
        open={askScope !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setAskScope(null);
        }}
        purpose="save"
        only={askScope === null || askScope === "any" ? undefined : askScope}
        onChoose={(chosen) => {
          setScope(chosen);
          setAskScope(null);
          // Sent once the hidden answer is on the form; asked again on the next save.
          setTimeout(() => {
            formRef.current?.requestSubmit();
            setScope(null);
          }, 0);
        }}
      />
    </form>
  );
}

/**
 * What the Repeat section is missing (AC-9.1): a first date (the task's own
 * date), a weekly task's days, or the end it says it has. The server checks
 * it all again.
 */
function repeatProblemOf(data: FormData): RepeatProblem {
  const choice = parseRepeatChoice(String(data.get("repeat") ?? ""));
  if (!choice) return null;
  const first = data.get("type") === "appointment" ? data.get("date") : data.get("dueOn");
  if (!first) return "date";
  if (choice.frequency === "weekly" && (choice.weekdays ?? []).length === 0) return "weekdays";
  if (choice.ends === "on" && !choice.endsOn) return "end";
  if (choice.ends === "after" && !(choice.endCount && choice.endCount > 0)) return "end";
  return null;
}

/**
 * Which of "Just this one" and "From now on" a change allows (AC-9.6): a
 * new rule or new turns change the series, so only from now on; on a task
 * with turns, a different person is for this date only (changing the turns
 * is how it changes from now on), and so is a different date, since later
 * dates come from the rule.
 */
function scopeAllowed(
  data: FormData,
  values: TaskFormValues,
  repeating: NonNullable<TaskFormProps["repeating"]>,
): SeriesScope | "any" {
  if (data.has("repeat") || data.has("rotation") || data.has("rotationNone")) return "later";
  const day =
    data.get("type") === "appointment"
      ? String(data.get("date") ?? "") !== (values.date || values.dueOn)
      : String(data.get("dueOn") ?? "") !== (values.dueOn || values.date);
  const person =
    repeating.rotation.length > 0 && String(data.get("assigneeId") ?? "") !== values.assigneeId;
  return day || person ? "one" : "any";
}
