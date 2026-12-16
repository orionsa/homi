import { getLocale, getTranslations } from "next-intl/server";

import { layoutMonth, layoutWeek, type CalendarItem } from "@/modules/tasks";
import { CalendarMonth, CalendarWeek, PeriodSwitcher, type CalendarEntry } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

// Spec 007, T004: the calendar's week and month, with a busy made-up
// December 2026 (not real data). "Today" is fixed so the gallery's tests
// see the same thing every day. The page lays the items out with the tasks
// module's rule and hands the result to the components, which only draw.

const TODAY = "2026-12-16";
const WEEK = "2026-12-13";
const MONTH = "2026-12";

type Item = CalendarItem & CalendarEntry;

async function sampleItems(): Promise<Item[]> {
  const t = await getTranslations("gallery.samples");
  const open = (await getTranslations("tasks.row"))("open");
  const link = (id: string) => `#calendar-${id}`;
  const item = (
    id: string,
    kind: Item["kind"],
    startDay: string,
    title: string,
    more: Partial<Item> = {},
  ): Item => ({ id, kind, startDay, title, href: link(id), ...more });
  return [
    item("grandma", "bar", "2026-12-14", t("grandma"), { endDay: "2026-12-15" }),
    item("school-trip", "bar", "2026-12-16", t("schoolTrip"), { endDay: "2026-12-16" }),
    item("vacation", "bar", "2026-12-17", t("vacation"), { endDay: "2026-12-22" }),
    item("sink", "todo", "2026-12-16", t("fixSink"), { color: 6 }),
    item("dentist", "timed", "2026-12-16", t("dentist"), {
      color: 9,
      startTime: "16:00",
      time: "16:00–16:30",
    }),
    item("meeting", "timed", "2026-12-16", t("parentsMeeting"), {
      startTime: "19:00",
      time: "19:00–20:00",
      openLabel: open,
    }),
    item("plumber", "timed", "2026-12-15", t("plumber"), {
      color: 6,
      startTime: "08:00",
      time: "08:00–09:00",
      faded: true,
    }),
    item("packing", "todo", "2026-12-17", t("packing"), { openLabel: open }),
    item("groceries", "todo", "2026-12-03", t("bigShop"), { color: 12 }),
    item("trash", "todo", "2026-12-03", t("trash"), { color: 9 }),
    item("hotel", "todo", "2026-12-03", t("bookHotel"), { color: 6 }),
    item("birthday", "bar", "2026-12-28", t("birthday"), { endDay: "2026-12-28" }),
    // A later date of a repeating task, not made yet (spec 007, T020).
    item("trash-later", "todo", "2026-12-20", t("trash"), {
      color: 9,
      repeatingLabel: (await getTranslations("tasks.calendar"))("repeating"),
    }),
  ];
}

/** Day names in the page's language, from the day itself ("2026-12-16"), in UTC so the day never shifts. */
function dayFormat(locale: string, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
  return (day: string) => format.format(new Date(`${day}T00:00:00Z`));
}

/** CalendarWeek: a busy week, a list on a phone and seven columns on a computer. */
export async function CalendarWeekSection() {
  const t = await getTranslations("gallery");
  const calendar = await getTranslations("tasks.calendar");
  const locale = await getLocale();
  const week = layoutWeek(await sampleItems(), WEEK);
  const label = dayFormat(locale, { weekday: "long", day: "numeric", month: "numeric" });
  return (
    <GallerySection code="CalendarWeek" name={t("components.calendarWeek")}>
      <GalleryRow label={t("rows.calendarWeek")}>
        <div className="w-full">
          <CalendarWeek
            label={calendar("week", { day: label(WEEK) })}
            days={week.days.map((day) => ({ ...day, label: label(day.day) }))}
            rows={week.rows}
            today={TODAY}
            todayLabel={calendar("today")}
            emptyLabel={calendar("nothing")}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** CalendarMonth: a busy month, with bars across days and "+N more". */
export async function CalendarMonthSection() {
  const t = await getTranslations("gallery");
  const calendar = await getTranslations("tasks.calendar");
  const locale = await getLocale();
  const month = layoutMonth(await sampleItems(), MONTH);
  const label = dayFormat(locale, { weekday: "long", day: "numeric", month: "long" });
  const weekday = dayFormat(locale, { weekday: "short" });
  return (
    <GallerySection code="CalendarMonth" name={t("components.calendarMonth")}>
      <GalleryRow label={t("rows.calendarMonth")}>
        <div className="w-full">
          <CalendarMonth
            label={dayFormat(locale, { month: "long", year: "numeric" })(`${MONTH}-01`)}
            weekdays={month.weeks[0]!.days.map((day) => weekday(day.day))}
            weeks={month.weeks.map((week) => ({
              ...week,
              days: week.days.map((day) => ({
                ...day,
                label: label(day.day),
                moreLabel: day.more > 0 ? calendar("more", { count: day.more }) : undefined,
                summary:
                  day.all.length > 0 ? calendar("things", { count: day.all.length }) : undefined,
              })),
            }))}
            today={TODAY}
            todayLabel={calendar("today")}
            closeLabel={calendar("close")}
            emptyLabel={calendar("nothing")}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** PeriodSwitcher: the calendar's week, previous and next (links to this section, as a sample). */
export async function PeriodSwitcherSection() {
  const t = await getTranslations("gallery");
  const calendar = await getTranslations("tasks.calendar");
  return (
    <GallerySection code="PeriodSwitcher" name={t("components.periodSwitcher")}>
      <GalleryRow label={t("rows.periodSwitcher")}>
        <PeriodSwitcher
          title="13/12/2026 – 19/12/2026"
          previousHref="#gallery-PeriodSwitcher"
          nextHref="#gallery-PeriodSwitcher"
          label={calendar("period")}
          previousLabel={calendar("previousWeek")}
          nextLabel={calendar("nextWeek")}
        />
      </GalleryRow>
    </GallerySection>
  );
}
