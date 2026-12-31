"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useOptimistic, useRef, useState } from "react";

import {
  EmptyState,
  ListChecks,
  ListSection,
  RowList,
  SectionTitle,
  type SelectOption,
  ShoppingItemRow,
  Text,
  toast,
  useDesign,
} from "@/ui";

import { ShoppingSummary } from "../../../../summary/ShoppingSummary";
import { refreshScreen } from "../../../../screen-refresh";
import { setCheckedAction } from "../actions";
import { AddItemField, type Added } from "../AddItemField";
import { ItemSheet } from "../ItemSheet";
import { useNotSaved } from "../not-saved";
import type { ShownGroup, ShownItem } from "../shown";

type Check = { id: string; checked: boolean };

/** Focus target: the cart's heading. */
const CART = "cart";

/**
 * Shopping mode's items (spec 005, AC-2.1–2.3, AC-1.7; research R11). A tick
 * shows at once (`useOptimistic`); the server saves it, and the screen is
 * drawn again from the server's data. If it isn't saved, the tick goes back
 * and a message says so.
 *
 * A ticked item moves (into the cart, or back to its group), so the keyboard
 * focus moves with the person's place: to the next item of the part they
 * were in, else the cart's heading. The cart's count is announced.
 */
export function ShopView({
  listId,
  tripId,
  groups,
  groupOptions,
  going,
}: {
  listId: string;
  tripId: string;
  groups: ShownGroup[];
  groupOptions: SelectOption[];
  /** Who is going shopping, in words, for the summary card. */
  going?: string;
}) {
  const inNewLook = useDesign().kind === "look";
  const t = useTranslations("shopping");
  const router = useRouter();
  const notSaved = useNotSaved();
  // The checkbox to focus once the screen is drawn again (null: leave the focus be).
  const focusNext = useRef<string | null>(null);
  // Whether each item is checked as last drawn from the server's data.
  const saved = useRef(new Map<string, boolean>());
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

  useEffect(() => {
    saved.current = new Map(items.map((item) => [item.id, item.checked]));
  });
  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    const element =
      target === CART
        ? document.getElementById("shop-cart-place")
        : document.querySelector<HTMLElement>(`[data-item="${target}"] [role="checkbox"]`);
    element?.focus();
  });

  /** Where the focus goes when `item` leaves the part it's in: the item after it, or before it, else the cart. */
  function placeAfter(item: ShownItem): string {
    const part = isChecked(item) ? inCart : toBuy.flatMap((group) => group.items);
    const at = part.findIndex((each) => each.id === item.id);
    return (part[at + 1] ?? part[at - 1])?.id ?? CART;
  }

  function check(item: ShownItem, checked: boolean, retry = false) {
    // "Try again" on an older message: only if the item isn't that way already.
    if (retry && saved.current.get(item.id) === checked) return;
    const box = document.querySelector(`[data-item="${item.id}"] [role="checkbox"]`);
    if (box && box === document.activeElement) focusNext.current = placeAfter(item);
    startTransition(async () => {
      addCheck({ id: item.id, checked });
      try {
        // Once saved, the action's answer carries the screen's new data
        // (revalidatePath), shown as this transition ends: the tick stays.
        // Waiting for a separate refresh here would wait for this very
        // transition to end.
        const result = await setCheckedAction(listId, item.id, checked);
        if (result) {
          notSaved(() => check(item, checked, true), result.error.code);
          // Finished or removed meanwhile: show the list as it is now.
          router.refresh();
        }
      } catch {
        notSaved(() => check(item, checked, true));
      }
    });
  }

  async function added({ existingId: existingItem, summary }: Added) {
    if (summary) toast({ message: summary, tone: "success" });
    // Done once the list shows it.
    await refreshScreen();
    if (existingItem) {
      // The name is on the list already: open it, so its quantity can change (AC-1.8).
      setExisting(true);
      setOpenId(existingItem);
    }
  }

  const row = (item: ShownItem) => (
    <li key={item.id} data-item={item.id}>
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
      {/* Spec 012 (AC-3.2): it follows the ticks at once, saved or not yet, as the list does. */}
      {inNewLook ? (
        <ShoppingSummary items={items.length} inCart={inCart.length} going={going} />
      ) : null}
      <AddItemField listId={listId} tripId={tripId} onAdded={added} />
      {items.length === 0 ? (
        <EmptyState icon={ListChecks} title={t("empty.title")} description={t("empty.text")} />
      ) : (
        <>
          {toBuy.length === 0 ? <Text tone="muted">{t("shop.allInCart")}</Text> : null}
          {toBuy.map((group) => (
            <ListSection
              key={group.group}
              title={group.name}
              titleSize="label"
              id={`shop-group-${group.group}`}
              gap="xs"
            >
              <RowList lines={false}>{group.items.map(row)}</RowList>
            </ListSection>
          ))}
          <ListSection id="shop-cart" gap="xs" lineAbove>
            {/* Announced as it changes; focusable, for the focus to land on. */}
            <div aria-live="polite" id="shop-cart-place" tabIndex={-1} className="outline-none">
              <SectionTitle id="shop-cart" size="label">
                {t("shop.inCart", { count: inCart.length })}
              </SectionTitle>
            </div>
            {inCart.length > 0 ? <RowList lines={false}>{inCart.map(row)}</RowList> : null}
          </ListSection>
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
