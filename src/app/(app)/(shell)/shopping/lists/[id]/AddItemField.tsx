"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { isolate } from "@/lib/format";
import { itemLines, readLine } from "@/lib/item-lines";
import type { ShoppingErrorCode, Suggestion } from "@/modules/shopping";
import { SuggestingTextArea } from "@/ui";

import { addItemAction, addItemsAction, suggestAction } from "./actions";
import { completeLine, linesLeft, quantityBeside, shortened } from "./add-lines";
import { useNotSaved } from "./not-saved";
import { useTypedText } from "./TypedText";

/** How long typing pauses before suggestions are fetched (spec 005, research R3: at most every 200 ms). */
const SUGGEST_AFTER_MS = 200;

/** What one add did. One of the three is set. */
export type Added = {
  /** The name was on the list already and nothing changed: that item, to show (AC-3.2). */
  existingId?: string;
  /** A tapped suggestion's name, now on the list. */
  name?: string;
  /** What Add did, in words: "2 added · 1 updated" (AC-1.3). */
  summary?: string;
};

type Target = {
  listId: string;
  tripId: string;
  onAdded: (added: Added) => Promise<"done" | void> | "done" | void;
};

type Refusal = { code: ShoppingErrorCode; line?: string };

/**
 * The add field (spec 014): one item per line, typed or pasted, and one tap
 * on Add saves them all. Suggestions are for the line the cursor is on: with
 * one line a tap adds it at once (AC-1.6), with several it completes its line
 * (AC-1.7).
 *
 * Adding waits for the server. The text goes only once it's saved, so nothing
 * typed is ever lost (AC-3.5); what's typed meanwhile stays. `onAdded` runs
 * once it's saved (the list page shows it, quick add goes back). It returns
 * "done" when the field is finished with (quick add leaves the screen): it
 * then takes no more adds. When the list was finished meanwhile, the screen is
 * drawn again, so the next Add goes to the list's new current list; if there is
 * none (a quick list, or a deleted one), a list's own screens say so and show
 * the text to copy (AC-3.6, `TypedTextKeeper`).
 * Used on a list's page, in shopping mode and in quick add.
 */
export function AddItemField({ listId, tripId, onAdded }: Target) {
  const t = useTranslations("shopping");
  const router = useRouter();
  const notSaved = useNotSaved();
  const { text, setText, kept } = useTypedText();
  // The name on the cursor's line, without its number.
  const [typedName, setTypedName] = useState("");
  // Suggestions are one list's: quick add can switch lists under the text.
  const [found, setFound] = useState<{ listId: string; suggestions: Suggestion[] } | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestName = useRef("");
  // The text now, for "Try again" on an older message.
  const latestText = useRef(text);
  // An add in progress: a second tap does nothing.
  const adding = useRef(false);

  // The list chosen now: "Try again" on an older message adds to this one.
  const target = useRef<Target>({ listId, tripId, onAdded });

  useEffect(() => () => clearTimeout(typing.current ?? undefined), []);
  useEffect(() => {
    target.current = { listId, tripId, onAdded };
  });

  const lines = itemLines(text);
  const typed = typedName.toLocaleLowerCase();
  // The last answer, narrowed to what's typed since.
  const suggestions =
    found?.listId === listId && typed.length >= 2
      ? found.suggestions.filter((each) => each.name.toLocaleLowerCase().includes(typed))
      : [];

  function write(next: string) {
    latestText.current = next;
    setText(next);
  }

  function onLine(line: string) {
    const name = readLine(itemLines(line)[0] ?? "").name;
    latestName.current = name;
    setTypedName(name);
    clearTimeout(typing.current ?? undefined);
    if (name.length < 2) {
      setFound(null);
      return;
    }
    typing.current = setTimeout(async () => {
      try {
        const answer = await suggestAction(listId, name);
        // An answer for a name that's no longer on the line is dropped.
        if (latestName.current === name) setFound({ listId, suggestions: answer });
      } catch {
        // Suggestions are a help: without them, a typed name can still be added.
      }
    }, SUGGEST_AFTER_MS);
  }

  function noSuggestions() {
    clearTimeout(typing.current ?? undefined);
    latestName.current = "";
    setTypedName("");
    setFound(null);
  }

  /** Says why it wasn't saved: what's wrong with the text under the field, anything else as a message. */
  function refused({ code, line }: Refusal) {
    if (code === "line-too-long" && line) {
      setError(t("add.tooLong", { line: isolate(shortened(line)) }));
    } else if (code === "too-many-lines") {
      setError(t("add.tooMany"));
    } else {
      notSaved(() => {}, code);
      // Finished in the meantime: fetch the list's new current list, or that it ended.
      // Deleted: a list's own screens say so. Quick add doesn't refresh then: its
      // picker would move to another list by itself, and the next Add would go there.
      if (code === "not-current" || (code === "not-found" && kept)) router.refresh();
    }
  }

  /** Sends one add, and once it's saved takes `sent` out of the field. */
  async function save(
    sent: string,
    send: (to: Target) => Promise<Added | { error: Refusal }>,
    retry: () => void,
  ) {
    if (adding.current) return;
    adding.current = true;
    setBusy(true);
    setError(undefined);
    noSuggestions();
    let done = false;
    const to = target.current;
    try {
      const result = await send(to);
      if ("error" in result) {
        refused(result.error);
        return;
      }
      write(linesLeft(latestText.current, sent));
      done = (await to.onAdded(result)) === "done";
    } catch {
      notSaved(retry);
    } finally {
      // Once done, the field stays blocked: a second tap can't add again.
      adding.current = done;
      setBusy(done);
    }
  }

  /** Adds every line there is now, also when it's tried again. */
  function addAll() {
    const sent = latestText.current;
    const toAdd = itemLines(sent);
    if (toAdd.length === 0) return;
    void save(
      sent,
      async (to) => {
        const result = await addItemsAction(to.listId, { tripId: to.tripId, lines: toAdd });
        if ("error" in result) return result;
        if (result.existingId) return { existingId: result.existingId };
        const { added, updated, unchanged } = result;
        const parts = [
          added > 0 ? t("add.added", { count: added }) : null,
          updated > 0 ? t("add.updated", { count: updated }) : null,
          unchanged > 0 ? t("add.unchanged", { count: unchanged }) : null,
        ];
        return { summary: parts.filter((part) => part !== null).join(" · ") };
      },
      addAll,
    );
  }

  /** Adds the one line's suggestion, with the quantity typed on the line (AC-1.6). */
  function addSuggestion(suggestion: Suggestion, sent: string, suggestedOn = listId) {
    const quantity = quantityBeside(itemLines(sent)[0] ?? "", suggestion.name);
    void save(
      sent,
      async (to) => {
        // Another list was chosen since: its name still works there, its regular item doesn't.
        const regularItemId = to.listId === suggestedOn ? suggestion.regularItemId : null;
        const result = await addItemAction(to.listId, {
          tripId: to.tripId,
          name: suggestion.name,
          ...(regularItemId ? { regularItemId } : {}),
          ...(quantity ? { quantity } : {}),
        });
        if ("error" in result) return result;
        return result.existing ? { existingId: result.itemId } : { name: result.name };
      },
      () => addSuggestion(suggestion, sent, suggestedOn),
    );
  }

  return (
    <SuggestingTextArea
      label={t("add.label")}
      error={error}
      value={text}
      onChange={(next) => {
        write(next);
        setError(undefined);
      }}
      onLineChange={onLine}
      suggestions={suggestions.map((suggestion) => suggestion.name)}
      onPick={(index, line) => {
        const suggestion = suggestions[index]!;
        if (lines.length > 1) {
          write(completeLine(text, line, suggestion.name));
          noSuggestions();
        } else {
          addSuggestion(suggestion, text);
        }
      }}
      submitLabel={t("add.submit", { count: lines.length })}
      submitDisabled={lines.length === 0}
      onSubmit={addAll}
      busy={busy}
    />
  );
}
