import { getTranslations } from "next-intl/server";

import { Button, EmptyState, ListChecks, PageBody, TopBar } from "@/ui";

import type { EndedList } from "./load";
import { TypedTextToCopy } from "./TypedText";

/**
 * What a list's screens show once the list was finished (a quick list,
 * AC-4.3) or deleted (AC-3.6, AC-4.4) while they were open: they refresh
 * live, so someone else's finish or delete lands here (AC-2.9). What was typed
 * in the add field is shown too, to copy (spec 014, AC-3.6).
 */
export async function ListEnded({ ended }: EndedList) {
  const t = await getTranslations("shopping");
  return (
    <>
      <TopBar title={t("title")} back={{ href: "/shopping", label: t("back") }} />
      <PageBody>
        <EmptyState
          icon={ListChecks}
          title={ended === "finished" ? t("ended.finished") : t("ended.deleted")}
          description={ended === "finished" ? t("ended.finishedText") : t("ended.deletedText")}
          action={<Button href="/shopping">{t("ended.toShopping")}</Button>}
        />
        <TypedTextToCopy />
      </PageBody>
    </>
  );
}
