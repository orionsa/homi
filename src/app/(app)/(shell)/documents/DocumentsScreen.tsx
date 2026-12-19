import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { FormWidth, PageBody, TopBar } from "@/ui";

/**
 * The frame of every documents screen (spec 010, T008), like Events': the
 * top bar with the screen's title, and the content. The list has the menu
 * button; a screen inside it has Back to the screen above.
 */
export async function DocumentsScreen({
  title,
  back,
  form = false,
  userTitle = false,
  children,
}: {
  title: string;
  /** The screen above; leave it out on the list. */
  back?: string;
  form?: boolean;
  /** The title is a document's name as typed: it keeps its own direction. */
  userTitle?: boolean;
  children: ReactNode;
}) {
  const t = await getTranslations("documents");
  return (
    <>
      <TopBar
        title={title}
        back={back ? { href: back, label: t("back") } : undefined}
        userText={userTitle}
      />
      <PageBody>{form ? <FormWidth>{children}</FormWidth> : children}</PageBody>
    </>
  );
}
