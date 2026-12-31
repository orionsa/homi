"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  EmptyState,
  ListChecks,
  ListSection,
  RowList,
  type SelectOption,
  ShoppingItemRow,
  Text,
  toast,
} from "@/ui";

import { refreshScreen } from "../../../screen-refresh";
import { AddItemField, type Added } from "./AddItemField";
import { ItemSheet } from "./ItemSheet";
import type { ShownGroup } from "./shown";

/**
 * The list's items and the add field (spec 005, T008). Every change waits for
 * the server; the list is then drawn again from the server's data, so it never
 * shows a change that wasn't saved (AC-1.7, research R11).
 */
export function ListView({
  listId,
  tripId,
  count,
  groups,
  groupOptions,
  existingId,
}: {
  listId: string;
  tripId: string;
  /** How many items, in words; in the new look the summary card has them. */
  count?: string;
  groups: ShownGroup[];
  groupOptions: SelectOption[];
  /** An item already on the list that quick add tried to add again: shown open (AC-1.8). */
  existingId?: string;
}) {
  const t = useTranslations("shopping");
  const [openId, setOpenId] = useState<string | null>(existingId ?? null);
  const [existing, setExisting] = useState(existingId !== undefined);

  const items = groups.flatMap((group) => group.items);
  const open = items.find((item) => item.id === openId) ?? null;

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

  return (
    <div className="flex flex-col gap-4">
      <AddItemField listId={listId} tripId={tripId} onAdded={added} />
      {count === undefined ? null : (
        <div aria-live="polite">
          <Text tone="muted">{count}</Text>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState icon={ListChecks} title={t("empty.title")} description={t("empty.text")} />
      ) : (
        groups.map((group) => (
          <ListSection
            key={group.group}
            title={group.name}
            titleSize="label"
            id={`group-${group.group}`}
            gap="xs"
          >
            <RowList lines={false}>
              {group.items.map((item) => (
                <li key={item.id}>
                  <ShoppingItemRow
                    mode="list"
                    name={item.name}
                    quantity={item.quantity}
                    note={item.note}
                    notMustLabel={item.isNotMust ? t("item.notMust") : undefined}
                    carriedOverLabel={item.carriedOver ? t("item.carriedOver") : undefined}
                    inCartLabel={item.checked ? t("item.inCart") : undefined}
                    addedBy={item.addedBy}
                    onOpen={() => {
                      setExisting(false);
                      setOpenId(item.id);
                    }}
                  />
                </li>
              ))}
            </RowList>
          </ListSection>
        ))
      )}
      {open ? (
        <ItemSheet
          key={open.id}
          listId={listId}
          item={open}
          existing={existing}
          groupOptions={groupOptions}
          // A late "Try again" from an item closed earlier never closes another one.
          onClose={() => {
            setOpenId((shown) => (shown === open.id ? null : shown));
            // Closed: a reload doesn't open it again.
            if (existingId) window.history.replaceState(null, "", window.location.pathname);
          }}
        />
      ) : null}
    </div>
  );
}
