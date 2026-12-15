import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { FormWidth, PageBody, SectionTabs, TopBar } from "@/ui";

/** The task lists and the calendar, in the section bar's order (contracts/routes.md `/tasks`). */
export const TASK_SECTIONS = ["mine", "open", "all", "done", "calendar"] as const;
export type TaskSection = (typeof TASK_SECTIONS)[number];

const SECTION_HREF: Record<TaskSection, string> = {
  mine: "/tasks",
  open: "/tasks?view=open",
  all: "/tasks?view=all",
  done: "/tasks?view=done",
  calendar: "/tasks/calendar",
};

/**
 * The frame of every tasks screen (spec 007, T006), like money's: the top
 * bar with the screen's title, the lists' section bar with the current one
 * marked, and the content area. A list has the menu button; a screen inside
 * one has Back to the screen above. `form` keeps the content at a readable
 * width.
 */
export async function TasksScreen({
  title,
  section,
  back,
  form = false,
  userTitle = false,
  children,
}: {
  title: string;
  /** The current list or the calendar; none on a task's own screens. */
  section?: TaskSection;
  /** The screen above; leave it out on a list. */
  back?: string;
  form?: boolean;
  /** The title is a task's name as typed: it keeps its own direction. */
  userTitle?: boolean;
  children: ReactNode;
}) {
  const t = await getTranslations("tasks");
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
            items={TASK_SECTIONS.map((id) => ({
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
