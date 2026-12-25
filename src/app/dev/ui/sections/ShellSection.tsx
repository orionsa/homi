"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  Button,
  Card,
  CenteredCard,
  Columns,
  FormWidth,
  Input,
  NavDrawer,
  NavList,
  NavMenuProvider,
  NotificationBell,
  PageBody,
  QuickAddButton,
  SectionTabs,
  SideNav,
  Text,
  TopBar,
  type NavListItem,
  type QuickAddKind,
} from "@/ui";

import { NAV_ENTRIES, type NavId } from "../../../(app)/(shell)/navigation";
import { GalleryRow, GallerySection } from "./GallerySection";

// Spec 006: the app's frame, shown with made-up content. Links stay on this
// page (#…), and only sign-out leaves it.

/** Where each item of the sample menu leads: another heading on this page. */
const targets: Record<NavId, string> = {
  today: "NavDrawer",
  tasks: "TaskRow",
  money: "SideNav",
  shopping: "ShoppingItemRow",
  events: "EventRow",
  documents: "DocumentRow",
  houseSettings: "TopBar",
  members: "QuickAddButton",
  profile: "SectionTabs",
};

/** The app's own list (navigation.ts), with Today current and two tasks waiting. */
function useSampleNavigation() {
  const nav = useTranslations("navigation");
  const common = useTranslations("common");
  const t = useTranslations("gallery");
  const items: NavListItem[] = NAV_ENTRIES.map((entry) => ({
    id: entry.id,
    label: nav(entry.labelKey),
    icon: entry.icon,
    href: `#gallery-${targets[entry.id]}`,
    group: entry.group,
    size: entry.size,
    current: entry.id === "today",
    ...(entry.id === "tasks"
      ? { count: { value: 2, label: t("samples.waitingCount", { count: 2 }) } }
      : {}),
  }));
  return {
    label: nav("label"),
    items,
    houseName: t("samples.houseValue"),
    houseEmoji: "🏡",
    signOut: { label: common("signOut"), action: "/sign-out" },
  };
}

function useSampleKinds(): QuickAddKind[] {
  const t = useTranslations("gallery");
  return [
    {
      id: "expense",
      label: t("samples.expense"),
      addLabel: t("samples.addExpense"),
      href: "#gallery-QuickAddButton",
    },
    {
      id: "task",
      label: t("samples.task"),
      addLabel: t("samples.addTask"),
      href: "#gallery-QuickAddButton",
    },
    {
      id: "event",
      label: t("samples.event"),
      addLabel: t("samples.addEvent"),
      href: "#gallery-QuickAddButton",
    },
  ];
}

/** NavDrawer: the phone's menu, opened from a button. */
export function NavDrawerSection() {
  const t = useTranslations("gallery");
  const nav = useTranslations("navigation");
  const common = useTranslations("common");
  const navigation = useSampleNavigation();
  const [open, setOpen] = useState(false);
  return (
    <GallerySection code="NavDrawer" name={t("components.navDrawer")}>
      <GalleryRow label={t("rows.drawer")}>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {t("samples.openDrawer")}
        </Button>
      </GalleryRow>
      <NavDrawer
        open={open}
        onOpenChange={setOpen}
        title={nav("menu")}
        closeLabel={common("close")}
      >
        <NavList {...navigation} />
      </NavDrawer>
    </GallerySection>
  );
}

/** SideNav: the computer's sidebar, drawn in place. */
export function SideNavSection() {
  const t = useTranslations("gallery");
  const nav = useTranslations("navigation");
  const navigation = useSampleNavigation();
  const kinds = useSampleKinds();
  const bell = (count: number) => nav("bell", { count });
  return (
    <GallerySection code="SideNav" name={t("components.sideNav")}>
      <GalleryRow label={t("rows.sidebar")}>
        <SideNav
          {...navigation}
          placement="inline"
          bell={<NotificationBell href="#gallery-NotificationBell" count={2} label={bell(2)} />}
          quickAdd={
            <QuickAddButton kinds={kinds.slice(0, 1)} label={nav("add")} variant="labelled" />
          }
        />
      </GalleryRow>
    </GallerySection>
  );
}

/** TopBar: a part's main screen (menu) and a screen inside it (back). */
export function TopBarSection() {
  const t = useTranslations("gallery");
  const nav = useTranslations("navigation");
  const [opened, setOpened] = useState(0);
  return (
    <GallerySection code="TopBar" name={t("components.topBar")}>
      <GalleryRow label={t("rows.topBars")}>
        <div className="flex w-full flex-col gap-2" data-testid="top-bar-samples">
          <NavMenuProvider
            label={nav("menu")}
            onOpen={() => setOpened(opened + 1)}
            end={
              <NotificationBell
                href="#gallery-NotificationBell"
                count={2}
                label={nav("bell", { count: 2 })}
              />
            }
          >
            <TopBar title={nav("today")} sticky={false} />
            <TopBar
              title={t("samples.billsTitle")}
              back={{ href: "#gallery-TopBar", label: nav("back") }}
              sticky={false}
            />
          </NavMenuProvider>
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** QuickAddButton: with no, one and three kinds, and the floating one. */
export function QuickAddSection() {
  const t = useTranslations("gallery");
  const nav = useTranslations("navigation");
  const kinds = useSampleKinds();
  const [floating, setFloating] = useState(false);
  return (
    <GallerySection code="QuickAddButton" name={t("components.quickAdd")}>
      <GalleryRow label={t("rows.quickAddKinds")}>
        <div className="flex w-full max-w-64 flex-col gap-2" data-testid="quick-add-samples">
          <Text variant="caption" tone="muted">
            {t("samples.noKinds")}
          </Text>
          <QuickAddButton kinds={[]} label={nav("add")} variant="labelled" />
          <QuickAddButton kinds={kinds.slice(0, 1)} label={nav("add")} variant="labelled" />
          <QuickAddButton kinds={kinds} label={nav("add")} variant="labelled" />
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.quickAddFloating")}>
        <Button variant="secondary" onClick={() => setFloating(!floating)}>
          {floating ? t("samples.hideFloating") : t("samples.showFloating")}
        </Button>
      </GalleryRow>
      {floating ? <QuickAddButton kinds={kinds} label={nav("add")} variant="floating" /> : null}
    </GallerySection>
  );
}

/** SectionTabs: money's five sections, the third one current. */
export function SectionTabsSection() {
  const t = useTranslations("gallery");
  const sections = ["secMonth", "secBills", "secIncome", "secTags", "secSettings"] as const;
  // Each goes to another heading on this page, so no link leads nowhere.
  const targets = ["NavDrawer", "SideNav", "TopBar", "QuickAddButton", "SectionTabs"] as const;
  return (
    <GallerySection code="SectionTabs" name={t("components.sectionTabs")}>
      <GalleryRow label={t("rows.sections")}>
        <div className="w-full min-w-0">
          <SectionTabs
            label={t("samples.sectionsLabel")}
            items={sections.map((key, index) => ({
              label: t(`samples.${key}`),
              href: `#gallery-${targets[index]}`,
              current: index === 3,
            }))}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** PageBody, Columns and FormWidth: the widths of a framed screen. */
export function PageBodySection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="PageBody" name={t("components.pageBody")}>
      <GalleryRow label={t("rows.columns")}>
        <div className="w-full rounded-lg border border-dashed border-border">
          <PageBody as="div">
            <Columns
              main={
                <Card>
                  <Text variant="subtitle" as="h3">
                    {t("samples.listTitle")}
                  </Text>
                </Card>
              }
              aside={
                <Card>
                  <Text variant="subtitle" as="h3">
                    {t("samples.summaryTitle")}
                  </Text>
                </Card>
              }
            />
            <FormWidth>
              <Input label={t("samples.name")} />
              <Card>
                <Text>{t("samples.lastRow")}</Text>
              </Card>
              <Button fullWidth>{demo("primary")}</Button>
            </FormWidth>
          </PageBody>
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** CenteredCard: a visitors' screen or a setup step, framed on computers. */
export function CenteredCardSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="CenteredCard" name={t("components.centeredCard")}>
      <GalleryRow label={t("rows.card")}>
        <div className="w-full overflow-hidden rounded-lg border border-dashed border-border">
          <CenteredCard as="div">
            <Text variant="title" as="h3">
              {t("samples.cardTitle")}
            </Text>
            <Input label={t("samples.email")} />
            <Button fullWidth>{demo("next")}</Button>
          </CenteredCard>
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
