"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Checkbox, ChevronUp, IconButton, Input, SegmentedControl, Select, Text } from "@/ui";

import type { RepeatChoice } from "./repeat-form";
import { weekdayName } from "./repeat-words";

/** What the Repeat section found missing when the person pressed Save (TaskForm checks). */
export type RepeatProblem = "weekdays" | "end" | "date" | null;

type Frequency = RepeatChoice["frequency"];

/**
 * The task form's "Repeat" section (spec 007, AC-9.1; research R5): how
 * often (daily, weekly on chosen days, monthly on the first date's day or
 * weekday, yearly), every how many, when it ends, and optionally adults who
 * take turns, in the order they were tapped.
 *
 * It sends one hidden `repeat` field (JSON, repeat-form.ts) and a `rotation`
 * field per adult in turn order. When editing an occurrence they are sent
 * only if the person changed them: re-sending the same turns "from now on"
 * would restart them from the first adult (AC-9.6).
 */
export function RepeatFields({
  adults,
  initial,
  editing,
  problem,
  onRotationChange,
}: {
  /** Who can take turns: the house's active adults, the person first as "Me". */
  adults: readonly { id: string; name: string }[];
  /** The saved rule and turns, when editing an occurrence. */
  initial?: { choice: RepeatChoice; rotation: string[] };
  editing: boolean;
  problem: RepeatProblem;
  /** Tells the form whether turns decide who does each date (the assignee field is off then). */
  onRotationChange: (taking: boolean) => void;
}) {
  const t = useTranslations("tasks.form");
  const locale = useLocale();
  const start = initial?.choice;
  const [frequency, setFrequency] = useState<Frequency | "">(start?.frequency ?? "");
  const [interval, setInterval] = useState(String(start?.interval ?? 1));
  const [weekdays, setWeekdays] = useState<number[]>(start?.weekdays ?? []);
  const [monthBy, setMonthBy] = useState<"date" | "weekday">(start?.monthBy ?? "date");
  const [ends, setEnds] = useState<RepeatChoice["ends"]>(start?.ends ?? "never");
  const [endsOn, setEndsOn] = useState(start?.endsOn ?? "");
  const [endCount, setEndCount] = useState(String(start?.endCount ?? ""));
  const [rotation, setRotation] = useState<string[]>(initial?.rotation ?? []);

  const choice: RepeatChoice | null =
    frequency === ""
      ? null
      : {
          frequency,
          interval: Number(interval) || 1,
          ...(frequency === "weekly" ? { weekdays: [...weekdays].sort() } : {}),
          ...(frequency === "monthly" ? { monthBy } : {}),
          ends,
          ...(ends === "on" ? { endsOn } : {}),
          ...(ends === "after" ? { endCount: Number(endCount) || 0 } : {}),
        };
  const ruleChanged = JSON.stringify(choice) !== JSON.stringify(start ?? null);
  const rotationChanged = rotation.join() !== (initial?.rotation ?? []).join();
  const sendRule = choice !== null && (!editing || ruleChanged);
  const sendRotation = choice !== null && rotation.length > 0 && (!editing || rotationChanged);
  // Every adult unticked on a task with turns: the turns end from now on.
  const endRotation = editing && choice !== null && rotation.length === 0 && rotationChanged;

  function changeRotation(next: string[]) {
    setRotation(next);
    onRotationChange(
      next.length > 0 && (!editing || next.join() !== (initial?.rotation ?? []).join()),
    );
  }

  const nameOf = (id: string) => adults.find((adult) => adult.id === id)?.name ?? "";
  return (
    <div className="flex flex-col gap-6">
      {sendRule ? <input type="hidden" name="repeat" value={JSON.stringify(choice)} /> : null}
      {sendRotation
        ? rotation.map((id) => <input key={id} type="hidden" name="rotation" value={id} />)
        : null}
      {endRotation ? <input type="hidden" name="rotationNone" value="yes" /> : null}
      <Select
        label={t("repeat")}
        hint={editing ? t("repeatOnEditHint") : undefined}
        error={problem === "date" ? t("repeatNeedsDate") : undefined}
        value={frequency}
        onChange={(event) => {
          const next = event.target.value as Frequency | "";
          setFrequency(next);
          if (next === "") changeRotation([]);
        }}
        options={[
          // An occurrence keeps repeating; "Delete, from now on" ends it (AC-9.7).
          ...(editing ? [] : [{ value: "", label: t("repeatNone") }]),
          { value: "daily", label: t("repeatDaily") },
          { value: "weekly", label: t("repeatWeekly") },
          { value: "monthly", label: t("repeatMonthly") },
          { value: "yearly", label: t("repeatYearly") },
        ]}
      />
      {frequency === "" ? null : (
        <>
          <Input
            label={t("interval", { frequency })}
            type="number"
            inputMode="numeric"
            dir="ltr"
            value={interval}
            onChange={(event) => setInterval(event.target.value)}
          />
          {frequency === "weekly" ? (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-start text-label font-medium text-foreground">
                {t("weekdays")}
              </legend>
              {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                <Checkbox
                  key={day}
                  label={weekdayName(day, locale)}
                  checked={weekdays.includes(day)}
                  onCheckedChange={(checked) =>
                    setWeekdays((was) =>
                      checked ? [...was, day] : was.filter((other) => other !== day),
                    )
                  }
                />
              ))}
              {problem === "weekdays" ? (
                <Text variant="caption" tone="danger">
                  {t("weekdaysMissing")}
                </Text>
              ) : null}
            </fieldset>
          ) : null}
          {frequency === "monthly" ? (
            <Select
              label={t("monthBy")}
              value={monthBy}
              onChange={(event) => setMonthBy(event.target.value as "date" | "weekday")}
              options={[
                { value: "date", label: t("monthByDate") },
                { value: "weekday", label: t("monthByWeekday") },
              ]}
            />
          ) : null}
          <SegmentedControl
            legend={t("ends")}
            options={[
              { value: "never", label: t("endsNever") },
              { value: "on", label: t("endsOn") },
              { value: "after", label: t("endsAfter") },
            ]}
            value={ends}
            onChange={setEnds}
          />
          {ends === "on" ? (
            <Input
              label={t("endsOnDate")}
              type="date"
              value={endsOn}
              onChange={(event) => setEndsOn(event.target.value)}
              error={problem === "end" ? t("endMissing") : undefined}
            />
          ) : null}
          {ends === "after" ? (
            <Input
              label={t(editing ? "endCountLeft" : "endCount")}
              type="number"
              inputMode="numeric"
              dir="ltr"
              value={endCount}
              onChange={(event) => setEndCount(event.target.value)}
              error={problem === "end" ? t("endMissing") : undefined}
            />
          ) : null}
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-start text-label font-medium text-foreground">
              {t("rotation")}
            </legend>
            <Text variant="caption" tone="muted">
              {t("rotationHint")}
            </Text>
            {adults.map((adult) => (
              <Checkbox
                key={adult.id}
                label={adult.name}
                userText
                checked={rotation.includes(adult.id)}
                onCheckedChange={(checked) =>
                  changeRotation(
                    checked ? [...rotation, adult.id] : rotation.filter((id) => id !== adult.id),
                  )
                }
              />
            ))}
            {rotation.length > 1 ? (
              <ol className="mt-2 flex flex-col gap-1" data-testid="rotation-order">
                {rotation.map((id, position) => (
                  <li key={id} className="flex min-h-11 items-center gap-2">
                    <Text>
                      <bdi>{position + 1}.</bdi> <bdi>{nameOf(id)}</bdi>
                    </Text>
                    {position > 0 ? (
                      <IconButton
                        icon={ChevronUp}
                        size="sm"
                        label={t("moveUp", { name: nameOf(id) })}
                        onClick={() => {
                          const next = [...rotation];
                          [next[position - 1], next[position]] = [
                            next[position]!,
                            next[position - 1]!,
                          ];
                          changeRotation(next);
                        }}
                      />
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
          </fieldset>
        </>
      )}
    </div>
  );
}
