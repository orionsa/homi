import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import type { Locale } from "@/i18n/locale";
import { getMembership } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { currentGalleryPreview } from "@/lib/gallery-preview";
import { getDesign } from "@/lib/look";
import { parseTheme, Text } from "@/ui";

import { GallerySwitches } from "./GallerySwitches";
import { AvatarSection } from "./sections/AvatarSection";
import { BottomSheetSection } from "./sections/BottomSheetSection";
import { ButtonSection } from "./sections/ButtonSection";
import { CardSection } from "./sections/CardSection";
import { CheckboxSection } from "./sections/CheckboxSection";
import { ChipSection } from "./sections/ChipSection";
import { DialogSection } from "./sections/DialogSection";
import { EmptyStateSection } from "./sections/EmptyStateSection";
import { IconButtonSection } from "./sections/IconButtonSection";
import { InputSection } from "./sections/InputSection";
import { LoaderSection } from "./sections/LoaderSection";
import { NotificationBellSection, NotificationRowSection } from "./sections/NotificationsSection";
import {
  AmountInputSection,
  CategoryPickerSection,
  ComboboxSection,
  ComparisonBarsSection,
  MoneyRowSection,
  MonthSwitcherSection,
  PieChartSection,
  ProgressBarSection,
  SegmentedControlSection,
  ShareBarSection,
  SummaryTilesSection,
  TrendChartSection,
} from "./sections/MoneySection";
import {
  ChecklistCardSection,
  CoverPhotoSection,
  MemberRowSection,
  PhotoPickerSection,
} from "./sections/PhotoPickerSection";
import {
  ColorPickerSection,
  EmojiPickerSection,
  LookPickerSection,
  PalettePickerSection,
  StepsSection,
} from "./sections/PickersSection";
import { DocumentRowSection, FileRowSection } from "./sections/DocumentsSection";
import { ShoppingItemRowSection } from "./sections/ShoppingSection";
import { EventRowSection, PhotoGridSection, TaskRowSection } from "./sections/TasksSection";
import {
  CalendarMonthSection,
  CalendarWeekSection,
  PeriodSwitcherSection,
} from "./sections/CalendarSection";
import { QrCodeSection } from "./sections/QrCodeSection";
import { RowListSection } from "./sections/RowListSection";
import { SelectSection } from "./sections/SelectSection";
import {
  CenteredCardSection,
  NavDrawerSection,
  PageBodySection,
  QuickAddSection,
  SectionTabsSection,
  SideNavSection,
  TopBarSection,
} from "./sections/ShellSection";
import {
  HeroPanelSection,
  SummaryBarsSection,
  SummaryCardSection,
} from "./sections/SummarySection";
import { TextSection } from "./sections/TextSection";
import { ToastSection } from "./sections/ToastSection";

/**
 * The component gallery (spec 001, US3, T034; contracts/routes.md `/dev/ui`).
 *
 * Every component in the first set (contracts/ui-components.md) in every
 * variant, size and state, with switches for language, theme and look (spec
 * 012; today's design and its six accent palettes too), so the look of the app can be reviewed in one place.
 * Local and test only: "page not found" in production (AC-3.5), here and in
 * the request proxy. Each component has its own file in ./sections.
 */
export default async function ComponentGalleryPage() {
  if (isProduction(process.env)) notFound();
  const t = await getTranslations("gallery");
  const home = await getTranslations("home");

  // What the page is shown in now: the switches' choice, else the member's
  // own settings, else the defaults (see src/app/layout.tsx).
  const preview = await currentGalleryPreview();
  const membership = await getMembership();
  const current = {
    locale: (await getLocale()) as Locale,
    theme: parseTheme(preview.theme ?? membership?.member.theme),
    design: await getDesign(),
  };

  return (
    <main id="gallery-top" className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <header className="flex flex-col gap-2">
        <Text variant="display" tone="accent">
          Homi
        </Text>
        <Text tone="muted">{home("tagline")}</Text>
        <Text as="p" variant="subtitle">
          {t("title")}
        </Text>
        <Text variant="caption" tone="muted">
          {t("intro")}
        </Text>
      </header>
      <GallerySwitches current={current} />
      <TextSection />
      <ButtonSection />
      <IconButtonSection />
      <ChipSection />
      <AvatarSection />
      <CardSection />
      <InputSection />
      <CheckboxSection />
      <ColorPickerSection />
      <PalettePickerSection />
      <LookPickerSection />
      <EmojiPickerSection />
      <PhotoPickerSection />
      <BottomSheetSection />
      <DialogSection />
      <ToastSection />
      <EmptyStateSection />
      <LoaderSection />
      <StepsSection />
      <ChecklistCardSection />
      <MemberRowSection />
      <CoverPhotoSection />
      <AmountInputSection />
      <CategoryPickerSection />
      <SegmentedControlSection />
      <MonthSwitcherSection />
      <ComboboxSection />
      <MoneyRowSection />
      <SummaryTilesSection />
      <ProgressBarSection />
      <ShareBarSection />
      <PieChartSection />
      <TrendChartSection />
      <ComparisonBarsSection />
      <SelectSection />
      <SummaryCardSection />
      <SummaryBarsSection />
      <HeroPanelSection />
      <QrCodeSection />
      <RowListSection />
      <ShoppingItemRowSection />
      <TaskRowSection />
      <EventRowSection />
      <DocumentRowSection />
      <FileRowSection />
      <PhotoGridSection />
      <CalendarWeekSection />
      <CalendarMonthSection />
      <PeriodSwitcherSection />
      <NotificationBellSection />
      <NotificationRowSection />
      <NavDrawerSection />
      <SideNavSection />
      <TopBarSection />
      <QuickAddSection />
      <SectionTabsSection />
      <PageBodySection />
      <CenteredCardSection />
    </main>
  );
}
