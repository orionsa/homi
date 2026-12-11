import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { FormWidth, PageBody, SectionTabs, TopBar } from "@/ui";

/** Money's sections, in the section bar's order (spec 006, AC-5.1). */
export const MONEY_SECTIONS = ["month", "bills", "income", "tags", "settings"] as const;
export type MoneySection = (typeof MONEY_SECTIONS)[number];

const SECTION_HREF: Record<MoneySection, string> = {
  month: "/money",
  bills: "/money/bills",
  income: "/money/income",
  tags: "/money/tags",
  settings: "/money/settings",
};

/**
 * The frame of every money screen (spec 006, T007): the top bar with the
 * screen's title, money's section bar under it with the current section
 * marked (AC-5.1), and the content area.
 *
 * - A section's own screen (the month, bills, income, tags, settings) has the
 *   menu button; a screen inside one has Back to the screen above (AC-1.8).
 * - `form` keeps the content at a readable width (AC-2.5).
 */
export async function MoneyScreen({
  title,
  section,
  back,
  form = false,
  userTitle = false,
  children,
}: {
  title: string;
  /** The title is a name a person typed (a bill, a tag): it keeps its own direction. */
  userTitle?: boolean;
  section: MoneySection;
  /** The screen above; leave it out on a section's own screen. */
  back?: string;
  form?: boolean;
  children: ReactNode;
}) {
  const t = await getTranslations("money");
  const tabs = (
    <SectionTabs
      label={t("sections.label")}
      items={MONEY_SECTIONS.map((id) => ({
        label: t(`sections.${id}`),
        href: SECTION_HREF[id],
        current: id === section,
      }))}
    />
  );
  return (
    <>
      <TopBar
        title={title}
        back={back ? { href: back, label: t("back") } : undefined}
        userText={userTitle}
      />
      <PageBody>
        {tabs}
        {form ? <FormWidth>{children}</FormWidth> : children}
      </PageBody>
    </>
  );
}
