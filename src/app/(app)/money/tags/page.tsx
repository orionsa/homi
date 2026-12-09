import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listTags } from "@/modules/finance";
import { ArrowLeft, Button, Chip, EmptyState, ListChecks, Text } from "@/ui";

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
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/money" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("tagsPage.title")}
      </Text>
      {tags.length === 0 ? <EmptyState icon={ListChecks} title={t("tagsPage.empty")} /> : null}
      {groups.map((group) =>
        group.tags.length === 0 ? null : (
          <section
            key={group.key}
            className="flex flex-col gap-2"
            aria-label={group.key === "archived" ? t("tagsPage.archived") : t("tagsPage.title")}
          >
            {group.key === "archived" ? (
              <Text variant="subtitle" as="h2">
                {t("tagsPage.archived")}
              </Text>
            ) : null}
            <ul className="flex flex-col gap-2">
              {group.tags.map((tag) => (
                <li key={tag.id} className="flex items-center justify-between gap-3">
                  <Button href={`/money/tags/${tag.id}`} variant="ghost">
                    {tag.name}
                  </Button>
                  <Chip tone="neutral">{t("tagsPage.expenses", { count: tag.expenses })}</Chip>
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </main>
  );
}
