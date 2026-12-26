"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Checkbox, toast } from "@/ui";

import { setTypeAction } from "./actions";

/** A type with a setting, as the notifications module names it. */
type SettingType =
  | "task_asked"
  | "task_answered"
  | "task_reminder"
  | "task_unassigned_soon"
  | "task_comment"
  | "event_reminder"
  | "going_shopping"
  | "bill_waiting"
  | "budget_alert"
  | "renewal_coming_up"
  | "sheets_export_failed"
  | "calendar_sync_stopped";

/**
 * Which types come to the person's devices (spec 008, AC-5.1, AC-5.2): one
 * on/off box per type of a released feature, all on to start with. A type
 * turned off still shows in the list. Each change is saved at once.
 */
export function TypesForm({
  types,
  off,
}: {
  types: readonly SettingType[];
  off: readonly SettingType[];
}) {
  const t = useTranslations("profile.notifications.types");
  const errors = useTranslations("notificationsErrors");
  const [turnedOff, setTurnedOff] = useState<ReadonlySet<SettingType>>(new Set(off));
  const [pending, startTransition] = useTransition();

  function change(type: SettingType, on: boolean) {
    const before = turnedOff;
    const next = new Set(before);
    if (on) next.delete(type);
    else next.add(type);
    setTurnedOff(next);
    startTransition(async () => {
      const result = await setTypeAction(type, on);
      if (result.status === "ok") {
        toast({ message: t("saved"), tone: "success" });
      } else {
        setTurnedOff(before);
        toast({ message: errors(result.code), tone: "danger" });
      }
    });
  }

  return (
    <div className="flex flex-col gap-1" aria-busy={pending}>
      {types.map((type) => (
        <Checkbox
          key={type}
          label={t(type)}
          checked={!turnedOff.has(type)}
          onCheckedChange={(checked) => change(type, checked)}
        />
      ))}
    </div>
  );
}
