"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { isolate } from "@/lib/format";
import { Select, toast } from "@/ui";

import { AddItemField, type Added } from "../lists/[id]/AddItemField";

type ListChoice = { id: string; tripId: string; name: string };

/**
 * Quick add's form (spec 005, AC-1.9): which list (the Supermarket list
 * unless another was given or picked), then the add field, for one item or many
 * (spec 014, AC-1.8). Once saved: a message saying where they went, and back
 * where the person came from. A single name already on that list isn't added again: the list opens with that
 * item showing, so its quantity can be changed (AC-1.8).
 */
export function QuickAddItem({
  lists,
  initialListId,
  back,
}: {
  lists: ListChoice[];
  initialListId: string;
  back: string;
}) {
  const t = useTranslations("shopping");
  const router = useRouter();
  const [listId, setListId] = useState(initialListId);
  const list = lists.find((each) => each.id === listId) ?? lists[0]!;

  function added({ existingId, name, summary }: Added): "done" {
    if (existingId) {
      router.push(`/shopping/lists/${list.id}?existing=${encodeURIComponent(existingId)}`);
    } else {
      toast({
        message: name
          ? t("quickAdd.added", { name: isolate(name), list: isolate(list.name) })
          : t("quickAdd.summary", { summary: summary ?? "", list: isolate(list.name) }),
        tone: "success",
      });
      router.push(back);
    }
    // Leaving the screen: the field takes no second add meanwhile.
    return "done";
  }

  return (
    <div className="flex flex-col gap-4">
      <Select
        label={t("quickAdd.list")}
        options={lists.map((each) => ({ value: each.id, label: each.name }))}
        value={list.id}
        onChange={(event) => setListId(event.target.value)}
      />
      {/* The same field for every list, so choosing another keeps what was typed. */}
      <AddItemField listId={list.id} tripId={list.tripId} onAdded={added} />
    </div>
  );
}
