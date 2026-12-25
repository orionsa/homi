import { getLocale, getTranslations } from "next-intl/server";

import { formatDay, formatMonth } from "@/lib/format";
import { addMonths, isDay, monthOf, todayIn, type Day } from "@/lib/months";
import { withUserTransaction } from "@/lib/db/transaction";
import {
  addDays,
  daysOfWeek,
  getCalendar,
  layoutMonth,
  layoutWeek,
  weeksOfMonth,
  weekStartOf,
  type CalendarItem,
  type CalendarThing,
} from "@/modules/tasks";
import {
  Button,
  type CalendarEntry,
  CalendarMonth,
  CalendarWeek,
  HeroPanel,
  isMemberColor,
  PeriodSwitcher,
  SectionTabs,
} from "@/ui";

import { renewalTitle } from "../renewal-title";
import { tasksPage } from "../tasks-server";
import { TasksScreen } from "../TasksScreen";

type View = "week" | "month";
type Item = CalendarItem & CalendarEntry;

/** The calendar's address for a view and a day; the week and today are the defaults. */
function calendarHref(view: View, date?: Day): string {
  const params = new URLSearchParams({
    ...(view === "month" ? { view } : {}),
    ...(date ? { date } : {}),
  });
  const query = params.toString();
  return query ? `/tasks/calendar?${query}` : "/tasks/calendar";
}

/** A day's name in the page's language, from the day itself, in UTC so the day never shifts. */
function weekdayName(locale: string, style: "long" | "short") {
  const format = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" });
  return (day: Day) => format.format(new Date(`${day}T00:00:00Z`));
}

/**
 * The calendar (spec 007, AC-5.1–5.6; contracts/routes.md
 * `/tasks/calendar?view=week|month&date=`):
 *
 * - the week (the default) or the month around `date` (today in the house's
 *   time zone when missing or not a day); weeks start on Sunday (AC-5.1);
 * - previous and next week or month, and "Today", as links (AC-5.1);
 * - appointments at their time in their assignee's colour, or neutral with
 *   "Open"; Done ones faded (AC-5.2); to-dos on their due date, apart from
 *   timed things (AC-5.3); events at their time or as bars across their
 *   days (AC-5.4);
 * - every item opens its task or event (AC-5.5); in the month a busy day
 *   shows "+N more" and opens its full list (AC-5.6);
 * - repeating tasks' later dates, beyond the occurrences made so far,
 *   faded and marked as repeating (AC-9.2; plan, flagged point 1).
 *
 * In the new look the week or month switcher is on the coloured panel (spec
 * 012, AC-3.9).
 *
 * The tasks module lays things out; `CalendarWeek` and `CalendarMonth` only
 * draw.
 */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, house } = await tasksPage();
  const params = await searchParams;
  const view: View = params.view === "month" ? "month" : "week";
  const today = todayIn(house.timeZone);
  const date = typeof params.date === "string" && isDay(params.date) ? params.date : today;
  const t = await getTranslations("tasks");
  const renewalWords = await getTranslations("tasks.renewal");
  const locale = await getLocale();

  const weekStart = weekStartOf(date);
  const month = monthOf(date);
  const monthWeeks = weeksOfMonth(month);
  const from = view === "week" ? weekStart : monthWeeks[0]!;
  const to = view === "week" ? addDays(weekStart, 6) : addDays(monthWeeks.at(-1)!, 6);
  const things = await withUserTransaction(user, (tx) => getCalendar(tx, from, to));

  const items = things.map((thing: CalendarThing): Item => {
    const time = thing.startTime
      ? thing.endTime
        ? `${thing.startTime}–${thing.endTime}`
        : thing.startTime
      : undefined;
    return {
      id: thing.id,
      kind: thing.kind,
      startDay: thing.startDay,
      endDay: thing.endDay,
      startTime: thing.startTime,
      // Spec 010 (AC-4.5): a renewal's words before its name.
      title: renewalTitle(renewalWords, thing),
      // A later repeating date opens the series' next real occurrence (AC-9.2).
      href: `/${thing.source === "task" ? "tasks" : "events"}/${thing.opensId}`,
      color: isMemberColor(thing.color) ? thing.color : undefined,
      openLabel: thing.open ? t("row.open") : undefined,
      faded: thing.done,
      repeatingLabel: thing.repeating ? t("calendar.repeating") : undefined,
      time,
    };
  });

  const week = layoutWeek(items, weekStart);
  const longDay = weekdayName(locale, "long");
  const shortDay = weekdayName(locale, "short");
  const dayLabel = (day: Day) => `${longDay(day)} ${formatDay(day)}`;

  const previous = view === "week" ? addDays(weekStart, -7) : `${addMonths(month, -1)}-01`;
  const next = view === "week" ? addDays(weekStart, 7) : `${addMonths(month, 1)}-01`;

  return (
    <TasksScreen title={t("title")} section="calendar">
      <SectionTabs
        label={t("calendar.view")}
        items={(["week", "month"] as const).map((each) => ({
          label: t(each === "week" ? "calendar.viewWeek" : "calendar.viewMonth"),
          href: calendarHref(each, date === today ? undefined : date),
          current: each === view,
        }))}
      />
      <HeroPanel>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <PeriodSwitcher
              title={
                view === "week"
                  ? `${formatDay(weekStart)} – ${formatDay(addDays(weekStart, 6))}`
                  : formatMonth(month, locale)
              }
              previousHref={calendarHref(view, previous)}
              nextHref={calendarHref(view, next)}
              label={t("calendar.period")}
              previousLabel={t(
                view === "week" ? "calendar.previousWeek" : "calendar.previousMonth",
              )}
              nextLabel={t(view === "week" ? "calendar.nextWeek" : "calendar.nextMonth")}
            />
          </div>
          <Button href={calendarHref(view)} variant="secondary" size="sm">
            {t("calendar.today")}
          </Button>
        </div>
      </HeroPanel>
      {view === "week" ? (
        <CalendarWeek
          label={t("calendar.week", { day: dayLabel(weekStart) })}
          days={week.days.map((day) => ({ ...day, label: dayLabel(day.day) }))}
          rows={week.rows}
          today={today}
          todayLabel={t("calendar.today")}
          emptyLabel={t("calendar.nothing")}
        />
      ) : (
        <CalendarMonth
          label={formatMonth(month, locale)}
          weekdays={daysOfWeek(weekStart).map(shortDay)}
          weeks={layoutMonth(items, month).weeks.map((week) => ({
            ...week,
            days: week.days.map((day) => ({
              ...day,
              label: dayLabel(day.day),
              moreLabel: day.more > 0 ? t("calendar.more", { count: day.more }) : undefined,
              summary:
                day.all.length > 0 ? t("calendar.things", { count: day.all.length }) : undefined,
            })),
          }))}
          today={today}
          todayLabel={t("calendar.today")}
          closeLabel={t("calendar.close")}
          emptyLabel={t("calendar.nothing")}
        />
      )}
    </TasksScreen>
  );
}
