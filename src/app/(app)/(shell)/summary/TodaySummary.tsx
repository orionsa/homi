"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

import { formatDay } from "@/lib/format";
import { todayIn, type Day } from "@/lib/months";
import { SummaryBars, SummaryCard } from "@/ui";

import { todaySummary, type TodayThing } from "./today";

const MINUTE = 60_000;

/**
 * Calls back at every whole minute, and when the person comes back to the tab
 * or the phone: timers sleep while it's hidden.
 */
function onEachMinute(redraw: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(
      () => {
        redraw();
        wait();
      },
      MINUTE - (Date.now() % MINUTE),
    );
  };
  const onReturn = () => {
    if (document.visibilityState === "visible") redraw();
  };
  wait();
  document.addEventListener("visibilitychange", onReturn);
  window.addEventListener("pageshow", onReturn);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onReturn);
    window.removeEventListener("pageshow", onReturn);
  };
}

/**
 * Today's summary card, live (spec 012, AC-3.3; research R6): the next thing
 * and the minutes until it, moving on to the one after it without asking the
 * server. The first paint uses the server's minute, so both draw the same.
 * Only when the house's day has changed is the screen read again.
 */
export function TodaySummary({
  things,
  timeZone,
  day,
  minute,
}: {
  things: readonly TodayThing[];
  /** The house's time zone, and its day when `things` was read. */
  timeZone: string;
  day: Day;
  /** The server's clock, in whole minutes since 1970. */
  minute: number;
}) {
  const t = useTranslations("summary.today");
  const router = useRouter();
  // Things start on a whole minute, so counting whole minutes loses nothing.
  const now =
    MINUTE *
    useSyncExternalStore(
      onEachMinute,
      () => Math.floor(Date.now() / MINUTE),
      () => minute,
    );
  const dayNow = todayIn(timeZone, new Date(now));
  useEffect(() => {
    if (dayNow !== day) router.refresh();
  }, [dayNow, day, router]);

  const summary = todaySummary(things, now, timeZone);
  if (!summary) return null;
  const date = formatDay(dayNow);
  const bars = <SummaryBars kind="timeline" {...summary.bars} />;
  if (summary.kind === "rest") {
    return (
      <SummaryCard
        label={t("rest")}
        value={String(summary.count)}
        details={[date]}
        sentence={t("restSentence", { count: summary.count, date })}
        bars={bars}
      />
    );
  }
  const { thing, minutes, time, more } = summary;
  const facts = {
    title: thing.title,
    time,
    date,
    who: thing.names.length > 0 ? `, ${thing.names.join(", ")}` : "",
    more,
  };
  return (
    <SummaryCard
      label={t(minutes === null ? "nextAt" : "nextIn")}
      value={minutes === null ? time : String(minutes)}
      unit={minutes === null ? undefined : t("minutes")}
      title={thing.title}
      more={more}
      people={thing.people}
      details={[...thing.guests, ...(minutes === null ? [] : [time]), date]}
      sentence={
        minutes === null ? t("laterSentence", facts) : t("soonSentence", { ...facts, minutes })
      }
      bars={bars}
      href={thing.href}
    />
  );
}
