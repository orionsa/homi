"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";

import { Button, toast } from "@/ui";

import { TaskErrorText } from "../../../tasks/TaskError";
import { ReminderField, type ReminderChoice } from "../../../tasks/ReminderField";
import { saveHouseDefaultsAction, type DefaultsState } from "./actions";

/**
 * The house's reminder defaults (spec 008, AC-4.5): for new tasks and for
 * new events. "1 hour before" isn't offered: not every task or event has a
 * time.
 */
export function DefaultsForm({
  taskReminder,
  eventReminder,
}: {
  taskReminder: ReminderChoice;
  eventReminder: ReminderChoice;
}) {
  const t = useTranslations("houseSettings.notifications");
  const save = useTranslations("houseSettings");
  const [state, action, pending] = useActionState<DefaultsState, FormData>(
    saveHouseDefaultsAction,
    null,
  );
  const [task, setTask] = useState(taskReminder);
  const [event, setEvent] = useState(eventReminder);

  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state?.status === "saved" && handled.current !== state) {
      handled.current = state;
      toast({ message: t("saved"), tone: "success" });
    }
  }, [state, t]);

  return (
    <form action={action} className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-start text-label font-medium text-foreground">
          {t("tasks")}
        </legend>
        <ReminderField
          of="task"
          timed={false}
          value={task}
          onChange={setTask}
          name="taskReminder"
        />
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-start text-label font-medium text-foreground">
          {t("events")}
        </legend>
        <ReminderField
          of="event"
          timed={false}
          value={event}
          onChange={setEvent}
          name="eventReminder"
        />
      </fieldset>
      <TaskErrorText error={state?.status === "error" ? state.error : null} />
      <Button type="submit" loading={pending} fullWidth>
        {save("save")}
      </Button>
    </form>
  );
}
