"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";

import { Button, Checkbox, Input, Select, TextArea, toast } from "@/ui";

import { saveTaskAction, type TaskFormState } from "./actions";
import { TaskErrorText } from "./TaskError";

export type TaskFormValues = {
  title: string;
  /** "" for no due date. */
  dueOn: string;
  /** "" for nobody. */
  assigneeId: string;
  description: string;
  forWhom: string[];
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
};

/**
 * A task's form (spec 007, AC-1.1, AC-1.5, AC-1.9; research R11).
 *
 * Quick add first: the title (focused), the due date and who does it, then
 * Save, so a to-do is saved in a few seconds. "More details" opens the rest
 * on the same page: who it's for and a description. The details are only
 * hidden while closed, never removed, so nothing typed is lost.
 */
export function TaskForm({
  taskId,
  seenStatus,
  assignees,
  members,
  values,
  back,
  detailsOpen = false,
}: TaskFormProps) {
  const t = useTranslations("tasks.form");
  const router = useRouter();
  const [state, action, pending] = useActionState<TaskFormState, FormData>(saveTaskAction, null);
  const [open, setOpen] = useState(detailsOpen);
  const [forWhom, setForWhom] = useState<string[]>(values.forWhom);
  const [titleMissing, setTitleMissing] = useState(false);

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
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    setTitleMissing(title === "");
    if (title === "") event.preventDefault();
  }

  const error = state && "error" in state ? state.error : null;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      {taskId ? <input type="hidden" name="taskId" value={taskId} /> : null}
      {seenStatus ? <input type="hidden" name="seenStatus" value={seenStatus} /> : null}
      <input type="hidden" name="back" value={back} />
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
      <Input label={t("dueOn")} type="date" name="dueOn" defaultValue={values.dueOn} />
      <Select
        label={t("assignee")}
        name="assigneeId"
        defaultValue={values.assigneeId}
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
      </div>

      <TaskErrorText error={error} />
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
    </form>
  );
}
