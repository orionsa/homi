import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";

import { withUserTransaction } from "@/lib/db/transaction";
import { isCategoryInUse, listCategories } from "@/modules/finance";
import { Card, isCategoryColor, Text } from "@/ui";

import { MoneyScreen } from "../../../MoneyScreen";

import { categoryNamer, moneyPage } from "../../../money-server";
import { CategoryForm } from "../CategoryForm";
import { DeleteCategory } from "./DeleteCategory";

/**
 * One category (spec 003, AC-7.2, AC-7.5): its name, emoji and colour, and
 * deleting it (moving what's in it first).
 */
export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await moneyPage();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const t = await getTranslations("money");
  const nameOf = await categoryNamer();
  const loaded = await withUserTransaction(user, async (tx) => {
    const categories = await listCategories(tx, { includeHidden: true });
    const category = categories.find((each) => each.id === id);
    if (!category) return null;
    return { categories, category, inUse: await isCategoryInUse(tx, id) };
  });
  if (!loaded) notFound();
  const { categories, category, inUse } = loaded;
  const name = nameOf(category);
  return (
    <MoneyScreen
      title={`${category.emoji} ${name}`}
      userTitle
      section="settings"
      back="/money/settings/categories"
      form
    >
      <Card as="section" labelledBy="edit-category">
        <div className="flex flex-col gap-4">
          <Text variant="subtitle" as="h2" id="edit-category">
            {t("categoriesPage.editTitle")}
          </Text>
          <CategoryForm
            categoryId={category.id}
            name={name}
            emoji={category.emoji}
            color={isCategoryColor(category.color) ? category.color : 1}
            taken={categories
              .filter((each) => each.id !== category.id)
              .map((each) => each.color)
              .filter(isCategoryColor)}
          />
        </div>
      </Card>
      <Card as="section" labelledBy="delete-category">
        <div className="flex flex-col gap-4">
          <Text variant="subtitle" as="h2" id="delete-category">
            {t("categoriesPage.deleteTitle")}
          </Text>
          <Text tone="muted">
            {inUse ? t("categoriesPage.deleteInUse") : t("categoriesPage.deleteText")}
          </Text>
          <DeleteCategory
            categoryId={category.id}
            inUse={inUse}
            others={categories
              .filter((each) => each.id !== category.id)
              .map((each) => ({ value: each.id, label: `${each.emoji} ${nameOf(each)}` }))}
          />
        </div>
      </Card>
    </MoneyScreen>
  );
}
