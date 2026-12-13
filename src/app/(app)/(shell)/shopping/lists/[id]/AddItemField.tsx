"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { isolate } from "@/lib/format";
import type { Suggestion } from "@/modules/shopping";
import { Combobox, type ComboboxChoice } from "@/ui";

import { addItemAction, suggestAction } from "./actions";
import { useNotSaved } from "./not-saved";

/** How long typing pauses before suggestions are fetched (research R3: at most every 200 ms). */
const SUGGEST_AFTER_MS = 200;

export type Added = { itemId: string; existing: boolean; name: string };

/**
 * The add field (spec 005, AC-1.2, AC-1.3, AC-1.8, AC-1.9): suggestions as
 * you type (one tap adds one), Enter adds what was typed. Adding waits for
 * the server; `onAdded` runs once it's saved (the list page shows it, quick
 * add goes back). `onAdded` returns "done" when the field is finished with
 * (quick add leaves the screen): it then takes no more adds. If an add isn't
 * saved, it says so (AC-1.7); when the list was finished meanwhile, the
 * screen is drawn again, so the next add goes to the list's new current list.
 * Used on a list's page and in quick add.
 */
export function AddItemField({
  listId,
  tripId,
  onAdded,
}: {
  listId: string;
  tripId: string;
  onAdded: (added: Added) => Promise<"done" | void> | "done" | void;
}) {
  const t = useTranslations("shopping");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef("");
  // An add in progress: a second Enter waits for it. The field stays enabled,
  // so the phone's keyboard stays open for the next item.
  const adding = useRef(false);

  useEffect(() => () => clearTimeout(typing.current ?? undefined), []);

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
    const name = suggestion?.name ?? choice.name;
    const input = {
      tripId,
      name,
      ...(suggestion?.regularItemId ? { regularItemId: suggestion.regularItemId } : {}),
    };
    if (adding.current) return;
    adding.current = true;
    setSuggestions([]);
    let done = false;
    try {
      const result = await addItemAction(listId, input);
      if ("error" in result) {
        notSaved(() => add(choice), result.error.code);
        // Finished in the meantime: fetch the list's new current list.
        if (result.error.code === "not-current") router.refresh();
        return;
      }
      done = (await onAdded(result)) === "done";
    } catch {
      notSaved(() => add(choice));
    } finally {
      // Once done, the field stays blocked: a second tap can't add again.
      adding.current = done;
    }
  }

  return (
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
  );
}
