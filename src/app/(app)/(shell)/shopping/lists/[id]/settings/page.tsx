import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { listCategories } from "@/modules/finance";
import { GROUP_KEYS, getListSettings, isShoppingError } from "@/modules/shopping";
import { Card, FormWidth, PageBody, Text, TopBar } from "@/ui";

import { categoryNamer } from "../../../../money/money-server";
import { isTyped, listName } from "../../../list-name";
import { LiveRefresh } from "../../../LiveRefresh";
import { shoppingPage } from "../../../shopping-server";
import { DeleteListButton } from "./DeleteListButton";
import { ListDetailsForm } from "./ListDetailsForm";
import { RegularItems } from "./RegularItems";

/**
 * A recurring list's settings (spec 005, AC-3.1, 3.2, 3.5, 3.6;
 * contracts/routes.md `/shopping/lists/[id]/settings`): its name and
 * category; its regular items (add, change, mark not-must, reorder,
 * remove), which apply from the next list on; and "Delete list", except on
 * Supermarket. A quick list has no settings: "page not found".
 */
export default async function ListSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await shoppingPage();
  const { id } = await params;
  const t = await getTranslations("shopping");
  const groupName = await getTranslations("shoppingGroups");
  const nameOf = await categoryNamer();

  let loaded;
  try {
    loaded = await withUserTransaction(user, async (tx) => ({
      settings: await getListSettings(tx, id),
      // Hidden ones too: the list's own category still works when hidden
      // (spec edge cases); only visible ones are offered otherwise.
      categories: await listCategories(tx, { includeHidden: true }),
    }));
  } catch (error) {
    if (isShoppingError(error) && error.code === "not-found") notFound();
    throw error;
  }
  const { settings, categories } = loaded;
  const title = listName(
    { ...settings, createdAt: new Date() },
    { supermarket: t("supermarketList"), quickList: () => "" },
    house.timeZone,
  );
  const listHref = `/shopping/lists/${settings.id}`;
  const categoryOptions = categories
    .filter((category) => !category.hidden || category.id === settings.categoryId)
    .map((category) => ({ value: category.id, label: nameOf(category) }));

  return (
    <>
      <TopBar
        title={title}
        back={{ href: listHref, label: t("listSettings.back") }}
        userText={isTyped(settings)}
      />
      <PageBody>
        <LiveRefresh houseId={house.id} listId={settings.id} />
        <Card as="section" labelledBy="list-details">
          <div className="flex flex-col gap-4">
            <Text variant="subtitle" as="h2" id="list-details">
              {t("listSettings.detailsTitle")}
            </Text>
            <FormWidth>
              <ListDetailsForm
                listId={settings.id}
                isMain={settings.isMain}
                name={settings.name ?? ""}
                // A list left with no category (its category was deleted) chooses one here.
                categoryId={settings.categoryId ?? categoryOptions[0]?.value ?? ""}
                categoryOptions={categoryOptions}
              />
            </FormWidth>
          </div>
        </Card>

        <Card as="section" labelledBy="list-regulars">
          <div className="flex flex-col gap-4">
            <Text variant="subtitle" as="h2" id="list-regulars">
              {t("listSettings.regularTitle")}
            </Text>
            <Text tone="muted" variant="caption">
              {t("listSettings.regularText")}
            </Text>
            <FormWidth>
              <RegularItems
                listId={settings.id}
                items={settings.regularItems.map((item) => ({
                  ...item,
                  groupName: groupName(item.group),
                }))}
                groupOptions={GROUP_KEYS.map((key) => ({ value: key, label: groupName(key) }))}
              />
            </FormWidth>
          </div>
        </Card>

        {settings.isMain ? null : <DeleteListButton listId={settings.id} name={title} />}
      </PageBody>
    </>
  );
}
