"use client";

import { useTranslations } from "next-intl";
import { startTransition, useOptimistic, useState } from "react";

import { EmptyState, ListChecks, ShoppingItemRow, Text, type SelectOption } from "@/ui";

import { refreshScreen } from "../../../../screen-refresh";
import { setCheckedAction } from "../actions";
import { AddItemField, type Added } from "../AddItemField";
import { ItemSheet } from "../ItemSheet";
import { useNotSaved } from "../not-saved";
import type { ShownGroup, ShownItem } from "../shown";

type Check = { id: string; checked: boolean };

/**
 * Shopping mode's items (spec 005, AC-2.1–2.3, AC-1.7; research R11). A tick
 * shows at once (`useOptimistic`); the server saves it, and the screen is
 * drawn again from the server's data. If it isn't saved, the tick goes back
 * and a message says so.
 */
export function ShopView({
  listId,
  tripId,
  groups,
  groupOptions,
}: {
  listId: string;
  tripId: string;
  groups: ShownGroup[];
  groupOptions: SelectOption[];
}) {
  const t = useTranslations("shopping");
  const notSaved = useNotSaved();
  const [openId, setOpenId] = useState<string | null>(null);
  const [existing, setExisting] = useState(false);
  // Ticks not yet saved, on top of what the server says.
  const [checks, addCheck] = useOptimistic(
    new Map<string, boolean>(),
    (pending: Map<string, boolean>, check: Check) => new Map(pending).set(check.id, check.checked),
  );

  const isChecked = (item: ShownItem) => checks.get(item.id) ?? item.checked;
  const items = groups.flatMap((group) => group.items);
  const open = items.find((item) => item.id === openId) ?? null;
  const toBuy = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => !isChecked(item)) }))
    .filter((group) => group.items.length > 0);
  const inCart = items.filter(isChecked);

  function check(item: ShownItem, checked: boolean) {
    startTransition(async () => {
      addCheck({ id: item.id, checked });
      try {
        // Once saved, the action's answer carries the screen's new data
        // (revalidatePath), shown as this transition ends: the tick stays.
        // Waiting for a separate refresh here would wait for this very
        // transition to end.
        const result = await setCheckedAction(listId, item.id, checked);
        if (result) notSaved(() => check(item, checked), result.error.code);
      } catch {
        notSaved(() => check(item, checked));
      }
    });
  }

  async function added({ itemId, existing: already }: Added) {
    await refreshScreen();
    if (already) {
      // On the list already: open it, so its quantity can change (AC-1.8).
      setExisting(true);
      setOpenId(itemId);
    }
  }

  const row = (item: ShownItem) => (
    <li key={item.id}>
      <ShoppingItemRow
        mode="shop"
        name={item.name}
        quantity={item.quantity}
        note={item.note}
        notMustLabel={item.isNotMust ? t("item.notMust") : undefined}
        carriedOverLabel={item.carriedOver ? t("item.carriedOver") : undefined}
        addedBy={item.addedBy}
        checked={isChecked(item)}
        onCheckedChange={(checked) => check(item, checked)}
        openLabel={t("item.edit", { name: item.name })}
        onOpen={() => {
          setExisting(false);
          setOpenId(item.id);
        }}
      />
    </li>
  );

  return (
    <div className="flex flex-col gap-4">
      <AddItemField listId={listId} tripId={tripId} onAdded={added} />
      {items.length === 0 ? (
        <EmptyState icon={ListChecks} title={t("empty.title")} description={t("empty.text")} />
      ) : (
        <>
          {toBuy.length === 0 ? <Text tone="muted">{t("shop.allInCart")}</Text> : null}
          {toBuy.map((group) => (
            <section
              key={group.group}
              aria-labelledby={`shop-group-${group.group}`}
              className="flex flex-col gap-1"
            >
              <Text as="h2" variant="label" tone="muted" id={`shop-group-${group.group}`}>
                {group.name}
              </Text>
              <ul className="flex flex-col">{group.items.map(row)}</ul>
            </section>
          ))}
          <section aria-labelledby="shop-cart" className="flex flex-col gap-1 border-t pt-4">
            <Text as="h2" variant="label" tone="muted" id="shop-cart">
              {t("shop.inCart", { count: inCart.length })}
            </Text>
            {inCart.length > 0 ? <ul className="flex flex-col">{inCart.map(row)}</ul> : null}
          </section>
        </>
      )}
      {open ? (
        <ItemSheet
          key={open.id}
          listId={listId}
          item={open}
          existing={existing}
          groupOptions={groupOptions}
          onClose={() => setOpenId((shown) => (shown === open.id ? null : shown))}
        />
      ) : null}
    </div>
  );
}
