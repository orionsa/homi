import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate, formatDay, formatMoney } from "@/lib/format";
import {
  DEFAULT_CATEGORY_KEYS,
  listCategories,
  listDeleted,
  type DefaultCategoryKey,
} from "@/modules/finance";
import { Card, EmptyState, Text, Trash2 } from "@/ui";

import { MoneyScreen } from "../../MoneyScreen";

import { categoryNamer, moneyPage } from "../../money-server";
import { RestoreButton } from "./RestoreButton";

/**
 * "Deleted" (spec 003, AC-1.7; research R10; contracts/routes.md
 * `/money/settings/deleted`): the house's deleted money records, newest
 * first, with who deleted them and when; "Restore" on each.
 */
export default async function DeletedPage() {
  const { user, house } = await moneyPage();
  const t = await getTranslations("money");
  const nameOf = await categoryNamer();
  const categoryNames = await getTranslations("financeCategories");
  const isDefaultKey = (key: string): key is DefaultCategoryKey =>
    (DEFAULT_CATEGORY_KEYS as readonly string[]).includes(key);
  const { records, categories } = await withUserTransaction(user, async (tx) => ({
    records: await listDeleted(tx),
    categories: await listCategories(tx, { includeHidden: true }),
  }));
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  return (
    <MoneyScreen title={t("deletedPage.title")} section="settings" back="/money/settings">
      {records.length === 0 ? (
        <EmptyState icon={Trash2} title={t("deletedPage.empty")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {records.map((record) => {
            const category = record.categoryId ? categoryById.get(record.categoryId) : undefined;
            const name =
              record.label ??
              (record.defaultKey && isDefaultKey(record.defaultKey)
                ? categoryNames(record.defaultKey)
                : category
                  ? nameOf(category)
                  : t(`deletedPage.kinds.${record.kind}`));
            const when = formatDate(record.deletedAt, house.timeZone);
            return (
              <li key={`${record.kind}-${record.id}`}>
                <Card>
                  <div className="flex items-center justify-between gap-3">
                    {/* On a computer its facts sit on one line (spec 006, AC-2.4). */}
                    <div className="flex min-w-0 flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-baseline lg:gap-x-4">
                      <Text variant="caption" tone="muted">
                        {t(`deletedPage.kinds.${record.kind}`)}
                        {record.date ? ` · ${formatDay(record.date)}` : ""}
                      </Text>
                      <Text truncate userText>
                        {name}
                      </Text>
                      {record.amount !== null ? (
                        <Text weight="medium">
                          <bdi dir="ltr">{formatMoney(record.amount)}</bdi>
                        </Text>
                      ) : null}
                      <Text variant="caption" tone="muted">
                        {record.deletedBy
                          ? t("deletedPage.by", { name: record.deletedBy.name, date: when })
                          : t("deletedPage.byUnknown", { date: when })}
                      </Text>
                    </div>
                    <RestoreButton kind={record.kind} id={record.id} name={name} />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </MoneyScreen>
  );
}
