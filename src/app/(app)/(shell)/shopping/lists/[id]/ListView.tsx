"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { isolate } from "@/lib/format";
import type { Suggestion } from "@/modules/shopping";
import {
  Combobox,
  EmptyState,
  ListChecks,
  ShoppingItemRow,
  Text,
  type ComboboxChoice,
  type SelectOption,
} from "@/ui";

import { refreshScreen } from "../../../screen-refresh";
import { addItemAction, suggestAction } from "./actions";
import { ItemSheet } from "./ItemSheet";
import type { ShownGroup } from "./shown";
import { useNotSaved } from "./not-saved";

/** How long typing pauses before suggestions are fetched (research R3: at most every 200 ms). */
const SUGGEST_AFTER_MS = 200;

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
}: {
  listId: string;
  tripId: string;
  count: string;
  groups: ShownGroup[];
  groupOptions: SelectOption[];
}) {
  const t = useTranslations("shopping");
  const notSaved = useNotSaved();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [existing, setExisting] = useState(false);
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef("");
  // An add in progress: a second Enter waits for it. The field stays enabled,
  // so the phone's keyboard stays open for the next item.
  const adding = useRef(false);

  useEffect(() => () => clearTimeout(typing.current ?? undefined), []);

  const items = groups.flatMap((group) => group.items);
  const open = items.find((item) => item.id === openId) ?? null;

  function typed(text: string) {
    latest.current = text;
    clearTimeout(typing.current ?? undefined);
    if (text.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    typing.current = setTimeout(async () => {
      try {
        const found = await suggestAction(listId, text);
        // An answer for text that's no longer in the field is dropped.
        if (latest.current === text) setSuggestions(found);
      } catch {
        // Suggestions are a help: without them, a typed name can still be added.
      }
    }, SUGGEST_AFTER_MS);
  }

  async function add(choice: ComboboxChoice) {
    const suggestion = choice.id === null ? undefined : suggestions[Number(choice.id)];
    const input = {
      tripId,
      name: suggestion?.name ?? choice.name,
      ...(suggestion?.regularItemId ? { regularItemId: suggestion.regularItemId } : {}),
    };
    if (adding.current) return;
    adding.current = true;
    setSuggestions([]);
    try {
      const result = await addItemAction(listId, input);
      if ("error" in result) {
        notSaved(() => add(choice), result.error.code);
        return;
      }
      // Done once the list shows it.
      await refreshScreen();
      if (result.existing) {
        // The name is on the list already: open it, so its quantity can change (AC-1.8).
        setExisting(true);
        setOpenId(result.itemId);
      }
    } catch {
      notSaved(() => add(choice));
    } finally {
      adding.current = false;
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Combobox
        label={t("add.label")}
        // Each suggestion's place in the list stands in for its id.
        options={suggestions.map((suggestion, index) => ({
          id: String(index),
          name: suggestion.name,
        }))}
        value={[]}
        onChange={(chosen) => {
          if (chosen[0]) void add(chosen[0]);
        }}
        onTextChange={typed}
        keepTypedOnBlur={false}
        createFirst
        createLabel={(name) => t("add.create", { name: isolate(name) })}
        removeLabel={(name) => name}
        maxLength={60}
        maxSuggestions={8}
      />
      <div aria-live="polite">
        <Text tone="muted">{count}</Text>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={ListChecks} title={t("empty.title")} description={t("empty.text")} />
      ) : (
        groups.map((group) => (
          <section
            key={group.group}
            aria-labelledby={`group-${group.group}`}
            className="flex flex-col gap-1"
          >
            <Text as="h2" variant="label" tone="muted" id={`group-${group.group}`}>
              {group.name}
            </Text>
            <ul className="flex flex-col">
              {group.items.map((item) => (
                <li key={item.id}>
                  <ShoppingItemRow
                    mode="list"
                    name={item.name}
                    quantity={item.quantity}
                    note={item.note}
                    notMustLabel={item.isNotMust ? t("item.notMust") : undefined}
                    carriedOverLabel={item.carriedOver ? t("item.carriedOver") : undefined}
                    addedBy={item.addedBy}
                    onOpen={() => {
                      setExisting(false);
                      setOpenId(item.id);
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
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
          onClose={() => setOpenId((shown) => (shown === open.id ? null : shown))}
        />
      ) : null}
    </div>
  );
}
