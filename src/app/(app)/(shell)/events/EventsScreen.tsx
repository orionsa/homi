import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { FormWidth, PageBody, SectionTabs, TopBar } from "@/ui";

/** The events lists, in the section bar's order (contracts/routes.md `/events`). */
export const EVENT_SECTIONS = ["upcoming", "past"] as const;
export type EventSection = (typeof EVENT_SECTIONS)[number];

const SECTION_HREF: Record<EventSection, string> = {
  upcoming: "/events",
  past: "/events?past=1",
};

/**
 * The frame of every events screen (spec 007, T012), like Tasks': the top
 * bar with the screen's title, the lists' section bar (upcoming, past) with
 * the current one marked, and the content. A list has the menu button; a
 * screen inside one has Back to the screen above.
 */
export async function EventsScreen({
  title,
  section,
  back,
  form = false,
  userTitle = false,
  children,
}: {
  title: string;
  /** The current list; none on an event's own screens. */
  section?: EventSection;
  /** The screen above; leave it out on a list. */
  back?: string;
  form?: boolean;
  /** The title is an event's name as typed: it keeps its own direction. */
  userTitle?: boolean;
  children: ReactNode;
}) {
  const t = await getTranslations("events");
  return (
    <>
      <TopBar
        title={title}
        back={back ? { href: back, label: t("back") } : undefined}
        userText={userTitle}
      />
      <PageBody>
        {section ? (
          <SectionTabs
            label={t("sections.label")}
            items={EVENT_SECTIONS.map((id) => ({
              label: t(`sections.${id}`),
              href: SECTION_HREF[id],
              current: id === section,
            }))}
          />
        ) : null}
        {form ? <FormWidth>{children}</FormWidth> : children}
      </PageBody>
    </>
  );
}
