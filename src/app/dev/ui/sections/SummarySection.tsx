import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { formatMoney } from "@/lib/format";
import { getDesign } from "@/lib/look";
import {
  HeroPanel,
  PeriodSwitcher,
  shareBars,
  SummaryBars,
  SummaryCard,
  Text,
  type TimelineSlot,
} from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { HeroAmountSample } from "./MoneySection";
import { sampleMembers } from "./sample-people";

// Spec 012, T004: the summary card's pieces, with made-up content. They exist
// only in the new look; in today's design the section says so.

/** Today by the half hour, 07:00–22:00: a dentist, a meeting and someone's class. */
const day: TimelineSlot[] = Array.from({ length: 30 }, (_, slot) => {
  if (slot === 3) return 6;
  if (slot >= 18 && slot <= 20) return "neutral";
  if (slot === 24 || slot === 25) return 9;
  return null;
});

async function OnlyInTheNewLook({ children }: { children: ReactNode }) {
  const t = await getTranslations("gallery");
  if ((await getDesign()).kind === "look") return children;
  return <Text tone="muted">{t("samples.newLookOnly")}</Text>;
}

function weekOf(letters: string) {
  const counts = [1, 3, 0, 2, 1, 0, 6];
  return [...letters].map((letter, index) => ({
    letter,
    count: counts[index] ?? 0,
    current: index === 1,
  }));
}

/** SummaryCard: a card of each kind, a long title, a long amount and one over budget. */
export async function SummaryCardSection() {
  const t = await getTranslations("gallery");
  const s = await getTranslations("gallery.summary");
  const week = weekOf(s("weekLetters"));
  const [dana, sam, ...others] = sampleMembers.map((member) => ({
    ...member,
    label: member.name.split(" ")[0] ?? member.name,
  }));
  const budget = 940_000;
  return (
    <GallerySection code="SummaryCard" name={t("components.summaryCard")}>
      <OnlyInTheNewLook>
        <GalleryRow label={t("rows.summaryToday")}>
          <SummaryCard
            label={s("nextIn")}
            value="40"
            unit={s("minutes")}
            title={s("dentist")}
            details={["08:30", "21/12/2026"]}
            people={[dana!]}
            sentence={s("todaySentence")}
            href="#gallery-SummaryCard"
            bars={
              <SummaryBars
                kind="timeline"
                slots={day}
                nowIndex={2}
                startLabel="07:00"
                endLabel="22:00"
              />
            }
          />
        </GalleryRow>
        <GalleryRow label={t("rows.summaryMonth")}>
          <SummaryCard
            label={s("expenses")}
            value={formatMoney(752_000)}
            details={[s("left", { amount: formatMoney(budget - 752_000) })]}
            sentence={s("monthSentence", {
              amount: formatMoney(752_000),
              left: formatMoney(budget - 752_000),
            })}
            bars={
              <SummaryBars
                kind="share"
                of={20}
                {...shareBars({ of: 20, value: 752_000, max: budget, estimate: 140_000 })}
              />
            }
          />
        </GalleryRow>
        <GalleryRow label={t("rows.summaryOver")}>
          <SummaryCard
            label={s("expenses")}
            value={formatMoney(123_456_789)}
            chip={s("over", { amount: formatMoney(24_000) })}
            sentence={s("overSentence", {
              amount: formatMoney(123_456_789),
              over: formatMoney(24_000),
            })}
            bars={
              <SummaryBars
                kind="share"
                of={20}
                {...shareBars({ of: 20, value: budget + 24_000, max: budget })}
              />
            }
          />
        </GalleryRow>
        <GalleryRow label={t("rows.summaryWeek")}>
          <SummaryCard
            label={s("dueThisWeek")}
            value="13"
            sentence={s("weekSentence")}
            bars={<SummaryBars kind="columns" columns={week} />}
          />
        </GalleryRow>
        <GalleryRow label={t("rows.summaryLong")}>
          <SummaryCard
            label={s("nextAt")}
            value="16:30"
            title={s("longTitle")}
            details={["21/12/2026", s("place")]}
            people={[sam!, dana!, ...others]}
            sentence={s("longSentence")}
            href="#gallery-SummaryCard"
          />
        </GalleryRow>
      </OnlyInTheNewLook>
    </GallerySection>
  );
}

/** SummaryBars: a share at 0, 1%, half (part estimated) and 100%, on the panel. */
export async function SummaryBarsSection() {
  const t = await getTranslations("gallery");
  const samples = [
    { key: "0", value: 0, estimate: 0 },
    { key: "1", value: 1, estimate: 0 },
    { key: "50", value: 50, estimate: 20 },
    { key: "100", value: 100, estimate: 0 },
  ];
  return (
    <GallerySection code="SummaryBars" name={t("components.summaryBars")}>
      <OnlyInTheNewLook>
        <GalleryRow label={t("rows.summaryShares")}>
          <HeroPanel>
            <div className="flex flex-col gap-4">
              {samples.map(({ key, value, estimate }) => (
                <div key={key} className="flex flex-col gap-1">
                  <Text variant="caption" tone="muted">
                    {`${key}%`}
                  </Text>
                  <SummaryBars
                    kind="share"
                    of={20}
                    {...shareBars({ of: 20, value, max: 100, estimate })}
                  />
                </div>
              ))}
            </div>
          </HeroPanel>
        </GalleryRow>
      </OnlyInTheNewLook>
    </GallerySection>
  );
}

/** HeroPanel: around the calendar's switcher, and around an amount with and without an error. */
export async function HeroPanelSection() {
  const t = await getTranslations("gallery");
  const calendar = await getTranslations("tasks.calendar");
  return (
    <GallerySection code="HeroPanel" name={t("components.heroPanel")}>
      <OnlyInTheNewLook>
        <GalleryRow label={t("rows.heroPeriod")}>
          <HeroPanel>
            <PeriodSwitcher
              title="13/12/2026 – 19/12/2026"
              previousHref="#gallery-HeroPanel"
              nextHref="#gallery-HeroPanel"
              label={t("rows.heroPeriod")}
              previousLabel={calendar("previousWeek")}
              nextLabel={calendar("nextWeek")}
            />
          </HeroPanel>
        </GalleryRow>
        <GalleryRow label={t("rows.heroAmount")}>
          <HeroPanel>
            <HeroAmountSample />
          </HeroPanel>
        </GalleryRow>
      </OnlyInTheNewLook>
    </GallerySection>
  );
}
