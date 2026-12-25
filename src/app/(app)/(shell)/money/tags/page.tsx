import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listTags } from "@/modules/finance";
import { Button, Chip, EmptyState, ListChecks, ListSection, RowList } from "@/ui";

import { MoneyScreen } from "../MoneyScreen";

import { moneyPage } from "../money-server";

/**
 * Tags (spec 003, AC-6.5–6.7; contracts/routes.md `/money/tags`): every tag,
 * archived ones in their own group, each opening its page (what it cost,
 * and renaming, archiving or deleting it).
 */
export default async function TagsPage() {
  const { user } = await moneyPage();
  const t = await getTranslations("money");
  const tags = await withUserTransaction(user, listTags);
  const groups = [
    { key: "active", tags: tags.filter((tag) => !tag.archived) },
    { key: "archived", tags: tags.filter((tag) => tag.archived) },
  ];
  return (
    <MoneyScreen title={t("tagsPage.title")} section="tags">
      {tags.length === 0 ? <EmptyState icon={ListChecks} title={t("tagsPage.empty")} /> : null}
      {groups.map((group) =>
        group.tags.length === 0 ? null : (
          <ListSection
            key={group.key}
            label={t("tagsPage.title")}
            title={group.key === "archived" ? t("tagsPage.archived") : undefined}
            id={`tags-${group.key}`}
          >
            <RowList lines="gap">
              {group.tags.map((tag) => (
                <li key={tag.id} className="flex items-center justify-between gap-3">
                  <Button href={`/money/tags/${tag.id}`} variant="ghost">
                    {tag.name}
                  </Button>
                  <Chip tone="neutral">{t("tagsPage.expenses", { count: tag.expenses })}</Chip>
                </li>
              ))}
            </RowList>
          </ListSection>
        ),
      )}
    </MoneyScreen>
  );
}
