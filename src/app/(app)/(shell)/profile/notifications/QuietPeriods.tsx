"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button, Input, RowList, SegmentedControl, Select, Text, toast } from "@/ui";

import { addQuietPeriodAction, removeQuietPeriodAction } from "./actions";

/** At most this many periods (data-model.md `quiet_hours`). */
const MAX_PERIODS = 10;

export type ShownQuietPeriod = {
  id: string;
  startDay: number | null;
  startTime: string;
  endDay: number | null;
  endTime: string;
};

/** The weekday's name in the person's language: 0 is Sunday. */
function weekdayName(day: number, locale: string): string {
  // 1 January 2023 was a Sunday.
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2023, 0, 1 + day)),
  );
}

/**
 * Quiet hours (spec 008, AC-5.3, AC-5.7): the person's periods, each with
 * Remove, and a form to add one, "every day" from a time to a time (which
 * may cross midnight) or from a day and time to a day and time. The times
 * are on the house's clocks, shown as they were set, whatever the device's
 * own time zone. At most 10.
 */
export function QuietPeriods({ periods }: { periods: readonly ShownQuietPeriod[] }) {
  const t = useTranslations("profile.notifications.quiet");
  const errors = useTranslations("notificationsErrors");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<"every" | "days">("every");
  const [sameTime, setSameTime] = useState(false);
  const days = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
    value: String(day),
    label: weekdayName(day, locale),
  }));

  function describe(period: ShownQuietPeriod): string {
    const time = { start: period.startTime, end: period.endTime };
    return period.startDay === null || period.endDay === null
      ? t("everyDayRange", time)
      : t("daysRange", {
          ...time,
          startDay: weekdayName(period.startDay, locale),
          endDay: weekdayName(period.endDay, locale),
        });
  }

  function run(step: () => ReturnType<typeof removeQuietPeriodAction>, done: string) {
    startTransition(async () => {
      const result = await step();
      if (result.status === "ok") toast({ message: done, tone: "success" });
      else toast({ message: errors(result.code), tone: "danger" });
    });
  }

  function add(form: HTMLFormElement) {
    const data = new FormData(form);
    const every = kind === "every";
    const period = {
      startDay: every ? null : Number(data.get("startDay")),
      endDay: every ? null : Number(data.get("endDay")),
      startTime: String(data.get("startTime") ?? ""),
      endTime: String(data.get("endTime") ?? ""),
    };
    const same = period.startDay === period.endDay && period.startTime === period.endTime;
    setSameTime(same);
    if (same) return;
    run(() => addQuietPeriodAction(period), t("added"));
  }

  return (
    <div className="flex flex-col gap-4">
      {periods.length === 0 ? (
        <Text tone="muted">{t("none")}</Text>
      ) : (
        <RowList lines={false} label={t("list")}>
          {periods.map((period) => (
            <li
              key={period.id}
              className="flex min-h-11 items-center justify-between gap-3"
              data-testid="quiet-period"
            >
              <Text>
                <bdi>{describe(period)}</bdi>
              </Text>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => run(() => removeQuietPeriodAction(period.id), t("removed"))}
              >
                {t("remove")}
              </Button>
            </li>
          ))}
        </RowList>
      )}
      {periods.length >= MAX_PERIODS ? (
        <Text tone="muted">{t("max")}</Text>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            add(event.currentTarget);
          }}
        >
          <SegmentedControl
            legend={t("add")}
            options={[
              { value: "every", label: t("everyDay") },
              { value: "days", label: t("someDays") },
            ]}
            value={kind}
            onChange={setKind}
          />
          <div className="grid grid-cols-2 gap-3">
            <div hidden={kind !== "days"}>
              <Select label={t("startDay")} name="startDay" defaultValue="5" options={days} />
            </div>
            <div hidden={kind !== "days"}>
              <Select label={t("endDay")} name="endDay" defaultValue="6" options={days} />
            </div>
            <Input
              label={t("startTime")}
              type="time"
              name="startTime"
              dir="ltr"
              defaultValue="22:00"
              required
            />
            <Input
              label={t("endTime")}
              type="time"
              name="endTime"
              dir="ltr"
              defaultValue="07:00"
              required
              error={sameTime ? t("sameTime") : undefined}
            />
          </div>
          <Button type="submit" variant="secondary" loading={pending}>
            {t("add")}
          </Button>
        </form>
      )}
    </div>
  );
}
