"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { formatDay } from "@/lib/format";
import { todayIn, type Day } from "@/lib/months";
import { SummaryBars, SummaryCard } from "@/ui";

import { unlessOffline } from "../shopping/live-refresh";
import { todaySummary, type TodayThing } from "./today";

const MINUTE = 60_000;
/** Asked this often for the new day, at most: a phone with a wrong date would never get it. */
const MOST_TRIES = 5;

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
 * Only when the house's day has changed is the screen read again: once there's
 * internet, and again a minute later if the server's clock wasn't there yet.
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
  const tries = useRef(0);
  useEffect(() => {
    if (dayNow === day) {
      tries.current = 0;
      return;
    }
    const ask = unlessOffline(() => {
      if (tries.current >= MOST_TRIES) return;
      tries.current += 1;
      router.refresh();
    });
    ask();
    window.addEventListener("online", ask);
    return () => window.removeEventListener("online", ask);
    // `now`: each minute until the new day's things are here.
  }, [dayNow, day, now, router]);

  const summary = todaySummary(things, now, timeZone);
  if (!summary) return null;
  // The day the things are from: past midnight, still yesterday until the new ones arrive.
  const date = formatDay(day);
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
