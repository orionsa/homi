import { getTranslations } from "next-intl/server";

import { Button, firstWord, PageBody, Settings, TopBar } from "@/ui";

import { GoingSign } from "../../GoingSign";
import { LiveRefresh } from "../../LiveRefresh";
import { shoppingPage } from "../../shopping-server";
import { ListView } from "./ListView";
import { DeleteListButton } from "./settings/DeleteListButton";
import { hasChecked, loadList } from "./load";
import { ListEnded } from "./ListEnded";

/**
 * A list (spec 005, AC-1.1–1.5, AC-1.8, AC-3.3; contracts/routes.md
 * `/shopping/lists/[id]`): its current items grouped in the fixed order,
 * with the number of items; the add field; each item opens a sheet; the way
 * into shopping mode (T012), and "Finish shopping" once something is checked
 * (T013); a recurring list's settings (T015), a quick list's "Delete" (T016);
 * "I'm going shopping" and its sign (T018).
 */
export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  // `?existing=<item id>`: quick add found the name already here (AC-1.8).
  searchParams: Promise<{ existing?: string | string[] }>;
}) {
  const { user, member, house } = await shoppingPage();
  const { id } = await params;
  const { existing } = await searchParams;
  const t = await getTranslations("shopping");
  const loaded = await loadList(user, house.timeZone, id);
  if ("ended" in loaded) return <ListEnded ended={loaded.ended} />;
  const list = loaded;

  return (
    <>
      <TopBar
        title={list.title}
        back={{ href: "/shopping", label: t("back") }}
        userText={list.userText}
      />
      <PageBody>
        <LiveRefresh houseId={house.id} listId={list.list.id} />
        {/* "I'm going shopping" (AC-6.1): the sign, or the button when nobody is going. */}
        {list.shopper ? (
          <GoingSign
            listId={list.list.id}
            tripId={list.tripId}
            shopper={{
              firstName: firstWord(list.shopper.name),
              isMe: list.shopper.id === member.id,
            }}
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button href={`/shopping/lists/${list.list.id}/shop`} variant="secondary">
            {t("shop.open")}
          </Button>
          <GoingSign
            listId={list.list.id}
            tripId={list.tripId}
            shopper={null}
            offer={!list.shopper}
          />
          {/* Only the adult going shopping finishes (AC-2.4). */}
          {hasChecked(list) && list.shopper?.id === member.id ? (
            <Button href={`/shopping/lists/${list.list.id}/finish`} variant="secondary">
              {t("finish.open")}
            </Button>
          ) : null}
          {list.list.kind === "recurring" ? (
            <Button href={`/shopping/history?list=${list.list.id}`} variant="ghost">
              {t("history.open")}
            </Button>
          ) : null}
          {list.list.kind === "recurring" ? (
            <Button
              href={`/shopping/lists/${list.list.id}/settings`}
              variant="ghost"
              icon={Settings}
            >
              {t("listSettings.open")}
            </Button>
          ) : (
            // A quick list has no settings; it can be deleted before it's finished (AC-4.4).
            <DeleteListButton listId={list.list.id} name={list.title} />
          )}
        </div>
        <ListView
          listId={list.list.id}
          tripId={list.tripId}
          count={list.count}
          groups={list.groups}
          groupOptions={list.groupOptions}
          existingId={typeof existing === "string" ? existing : undefined}
        />
      </PageBody>
    </>
  );
}
