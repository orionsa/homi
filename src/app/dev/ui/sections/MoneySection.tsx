"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { formatMoney } from "@/lib/format";
import type { DefaultCategoryKey } from "@/modules/finance";
import { isMonth, type Month } from "@/lib/months";
import {
  AmountInput,
  CategoryPicker,
  Combobox,
  MoneyRow,
  MonthSwitcher,
  ProgressBar,
  SegmentedControl,
  ShareBar,
  SummaryTiles,
  type CategoryChoice,
  type ComboboxChoice,
  type MemberColor,
} from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { sampleMembers } from "./sample-people";

// Spec 003, T006 and T007: the money components. Sample data only.

/** The 14 default categories, with the emoji and colours migration 0012 gives every house. */
const DEFAULT_CATEGORIES: { key: DefaultCategoryKey; emoji: string; color: MemberColor }[] = [
  { key: "housing", emoji: "🏠", color: 1 },
  { key: "bills", emoji: "💡", color: 2 },
  { key: "supermarket", emoji: "🛒", color: 3 },
  { key: "food_out", emoji: "🍽️", color: 4 },
  { key: "car", emoji: "🚗", color: 5 },
  { key: "health", emoji: "🩺", color: 6 },
  { key: "kids_education", emoji: "🎒", color: 7 },
  { key: "home_maintenance", emoji: "🛠️", color: 8 },
  { key: "clothes", emoji: "👕", color: 9 },
  { key: "leisure", emoji: "🏖️", color: 10 },
  { key: "subscriptions", emoji: "📺", color: 11 },
  { key: "gifts_events", emoji: "🎁", color: 12 },
  { key: "loans", emoji: "🏦", color: 1 },
  { key: "other", emoji: "📦", color: 2 },
];

/** AmountInput: empty with a hint, 0 where it is allowed, filled, with an error, disabled. */
export function AmountInputSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const amountErrors = useTranslations("amountErrors");
  const [agorot, setAgorot] = useState<number | null>(4250);
  return (
    <GallerySection code="AmountInput" name={t("components.amountInput")}>
      <GalleryRow label={t("rows.amountStates")}>
        <div className="flex w-full flex-col gap-4">
          <AmountInput
            label={t("samples.price")}
            hint={t("samples.priceHint")}
            errorMessage={(error) => amountErrors(error)}
          />
          <AmountInput
            label={t("samples.zeroAllowed")}
            defaultValue={0}
            allowZero
            required
            errorMessage={(error) => amountErrors(error)}
          />
          <AmountInput
            label={money("amount")}
            defaultValue={4250}
            onValueChange={setAgorot}
            errorMessage={(error) => amountErrors(error)}
            hint={agorot === null ? undefined : formatMoney(agorot)}
          />
          <AmountInput
            label={money("amount")}
            error={amountErrors("too-many-decimals")}
            errorMessage={(error) => amountErrors(error)}
          />
          <AmountInput
            label={money("amount")}
            defaultValue={125050}
            errorMessage={(error) => amountErrors(error)}
            disabled
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** CategoryPicker: the 14 default categories in the person's language, one chosen. */
export function CategoryPickerSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const names = useTranslations("financeCategories");
  const categories: CategoryChoice[] = DEFAULT_CATEGORIES.map((category) => ({
    id: category.key,
    name: names(category.key),
    emoji: category.emoji,
    color: category.color,
  }));
  const [chosen, setChosen] = useState<string | null>("supermarket");
  return (
    <GallerySection code="CategoryPicker" name={t("components.categoryPicker")}>
      <GalleryRow label={t("rows.categories")}>
        <CategoryPicker
          legend={money("category")}
          categories={categories}
          value={chosen}
          onChange={setChosen}
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** SegmentedControl: must or nice-to-have, "just this one" or "from now on", three choices, disabled. */
export function SegmentedControlSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const [must, setMust] = useState<"must" | "nice">("must");
  const [scope, setScope] = useState<"this" | "fromNow">("this");
  const [period, setPeriod] = useState<"month" | "quarter" | "year">("quarter");
  return (
    <GallerySection code="SegmentedControl" name={t("components.segmentedControl")}>
      <GalleryRow label={t("rows.twoOrThree")}>
        <div className="flex w-full flex-col gap-4">
          <SegmentedControl
            legend={money("mustOrNice")}
            options={[
              { value: "must", label: money("status.must") },
              { value: "nice", label: money("status.niceToHave") },
            ]}
            value={must}
            onChange={setMust}
          />
          <SegmentedControl
            legend={money("scope.legend")}
            options={[
              { value: "this", label: money("scope.justThis") },
              { value: "fromNow", label: money("scope.fromNow") },
            ]}
            value={scope}
            onChange={setScope}
          />
          <SegmentedControl
            legend={t("samples.period")}
            options={[
              { value: "month", label: t("samples.month") },
              { value: "quarter", label: t("samples.quarter") },
              { value: "year", label: t("samples.year") },
            ]}
            value={period}
            onChange={setPeriod}
          />
          <SegmentedControl
            legend={money("mustOrNice")}
            options={[
              { value: "must", label: money("status.must") },
              { value: "nice", label: money("status.niceToHave") },
            ]}
            value="nice"
            onChange={() => {}}
            disabled
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/**
 * MonthSwitcher: the month comes from the gallery's address (`month=2027-04`),
 * March 2027 without one, and the arrows change it, keeping the other switches.
 */
export function MonthSwitcherSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const locale = useLocale();
  const params = useSearchParams();
  const fromAddress = params.get("month");
  const month: Month = fromAddress !== null && isMonth(fromAddress) ? fromAddress : "2027-03";
  const hrefFor = (other: Month) => {
    const next = new URLSearchParams(params);
    next.set("month", other);
    return `/dev/ui?${next}#gallery-MonthSwitcher`;
  };
  return (
    <GallerySection code="MonthSwitcher" name={t("components.monthSwitcher")}>
      <GalleryRow label={t("rows.months")}>
        <MonthSwitcher
          month={month}
          locale={locale}
          hrefFor={hrefFor}
          label={money("month")}
          previousLabel={money("previousMonth")}
          nextLabel={money("nextMonth")}
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** Combobox: several tags, and one store, each suggesting or creating. */
export function ComboboxSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const tags = [
    { id: "tag-trip", name: t("samples.tagTrip") },
    { id: "tag-bar-mitzvah", name: t("samples.tagBarMitzvah") },
    { id: "tag-renovation", name: t("samples.tagRenovation") },
    { id: "tag-holidays", name: t("samples.tagHolidays") },
  ];
  const stores = [
    { id: "store-super", name: t("samples.storeSuper") },
    { id: "store-pharm", name: t("samples.storePharm") },
    { id: "store-hardware", name: t("samples.storeHardware") },
  ];
  const [chosenTags, setChosenTags] = useState<ComboboxChoice[]>([tags[0]!]);
  const [store, setStore] = useState<ComboboxChoice[]>([]);
  const create = (name: string) => money("create", { name });
  const remove = (name: string) => money("remove", { name });
  return (
    <GallerySection code="Combobox" name={t("components.combobox")}>
      <GalleryRow label={t("rows.several")}>
        <div className="w-full">
          <Combobox
            label={money("tags")}
            options={tags}
            value={chosenTags}
            onChange={setChosenTags}
            multiple
            createLabel={create}
            removeLabel={remove}
            maxLength={40}
          />
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.one")}>
        <div className="w-full">
          <Combobox
            label={money("store")}
            options={stores}
            value={store}
            onChange={setStore}
            createLabel={create}
            removeLabel={remove}
            maxLength={40}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/**
 * MoneyRow: an expense, an estimate, a refunded one, and a former member's.
 * Members show their first name beside the avatar, a former member the full
 * name (spec 006, AC-4.1); a long status wraps in a narrow column.
 */
export function MoneyRowSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const names = useTranslations("financeCategories");
  const [dana, sam, noa] = sampleMembers;
  // A sample date, as Homi shows dates (spec 001), then the category.
  const detail = (category: DefaultCategoryKey) => `12/03/2027 · ${names(category)}`;
  const firstName = <Member extends { name: string }>(member: Member) => ({
    ...member,
    label: member.name.split(" ")[0],
  });
  return (
    <GallerySection code="MoneyRow" name={t("components.moneyRow")}>
      <GalleryRow label={t("rows.moneyRows")}>
        <ul className="flex w-full flex-col">
          <li>
            <MoneyRow
              amount={48230}
              label={t("samples.groceries")}
              detail={detail("supermarket")}
              emoji="🛒"
              person={firstName(dana!)}
              href="#gallery-MoneyRow"
            />
          </li>
          <li>
            <MoneyRow
              amount={42000}
              label={t("samples.electricity")}
              detail={detail("bills")}
              emoji="💡"
              statuses={[
                { label: money("status.estimate"), tone: "estimate" },
                {
                  label: money("summary.notYetReal", { amount: "₪1,234.00" }),
                  tone: "estimate",
                },
              ]}
              href="#gallery-MoneyRow"
            />
          </li>
          <li>
            <MoneyRow
              amount={19990}
              label={t("samples.refundedShoes")}
              detail={detail("clothes")}
              emoji="👕"
              person={firstName(sam!)}
              statuses={[
                { label: money("status.refunded"), tone: "success" },
                { label: money("status.niceToHave"), tone: "neutral" },
              ]}
              href="#gallery-MoneyRow"
            />
          </li>
          <li>
            <MoneyRow
              amount={5900}
              label={t("samples.oldPhone")}
              detail={detail("subscriptions")}
              emoji="📺"
              person={{ ...noa!, label: noa!.name }}
              statuses={[
                { label: money("status.expected"), tone: "info" },
                { label: money("status.formerMember"), tone: "neutral" },
              ]}
              href="#gallery-MoneyRow"
            />
          </li>
        </ul>
      </GalleryRow>
    </GallerySection>
  );
}

/** SummaryTiles: money left; and overspent, with estimates. */
export function SummaryTilesSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const labels = {
    income: money("summary.income"),
    expenses: money("summary.expenses"),
    left: money("summary.left"),
  };
  return (
    <GallerySection code="SummaryTiles" name={t("components.summaryTiles")}>
      <GalleryRow label={t("rows.summary")}>
        <div className="flex w-full flex-col gap-4">
          <SummaryTiles income={1845000} expenses={1203050} left={641950} labels={labels} />
          <SummaryTiles
            income={1200000}
            expenses={1323450}
            left={-123450}
            labels={labels}
            expensesNote={money("summary.notYetReal", { amount: formatMoney(42000) })}
            estimatesMark={money("summary.includesEstimates")}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** The chart components' words, as a screen gives them (spec 009, T009). */
function useChartLabels() {
  const chart = useTranslations("ui.chart");
  return {
    progress: {
      part: chart("part"),
      amount: chart("amount"),
      value: chart("spent"),
      estimate: chart("ofWhichEstimated"),
      max: chart("budget"),
      estimated: chart("estimated"),
      overBy: (amount: string) => chart("overBy", { amount }),
    },
    share: {
      part: chart("part"),
      amount: chart("amount"),
      share: chart("share"),
      estimated: chart("estimated"),
    },
  };
}

/** ProgressBar: 40%, 85% (warning) and 110% (over budget), each with an estimated part. */
export function ProgressBarSection() {
  const t = useTranslations("gallery");
  const { progress } = useChartLabels();
  const bars = [
    { name: t("samples.groceries"), value: 40000, estimate: 5000, tone: "normal" as const },
    { name: t("samples.bills"), value: 85000, estimate: 25000, tone: "warning" as const },
    { name: t("samples.foodOut"), value: 110000, estimate: 10000, tone: "over" as const },
  ];
  return (
    <GallerySection code="ProgressBar" name={t("components.progressBar")}>
      <GalleryRow label={t("rows.progressBars")}>
        <ul className="flex w-full flex-col gap-4">
          {bars.map((bar) => (
            <li key={bar.name} className="flex flex-col gap-1">
              <span className="text-label text-foreground">{bar.name}</span>
              <ProgressBar
                label={bar.name}
                value={bar.value}
                max={100000}
                estimate={bar.estimate}
                tone={bar.tone}
                labels={progress}
              />
            </li>
          ))}
        </ul>
      </GalleryRow>
    </GallerySection>
  );
}

/** ShareBar: must and nice-to-have; and everything of one kind. */
export function ShareBarSection() {
  const t = useTranslations("gallery");
  const { share } = useChartLabels();
  const must = t("samples.must");
  const nice = t("samples.niceToHave");
  return (
    <GallerySection code="ShareBar" name={t("components.shareBar")}>
      <GalleryRow label={t("rows.shareBars")}>
        <div className="flex w-full flex-col gap-4">
          <ShareBar
            label={t("samples.mustAndNice")}
            parts={[
              { label: must, amount: 842050 },
              { label: nice, amount: 361000 },
            ]}
            labels={share}
          />
          <ShareBar
            label={t("samples.mustAndNice")}
            parts={[
              { label: must, amount: 120000 },
              { label: nice, amount: 0 },
            ]}
            labels={share}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
