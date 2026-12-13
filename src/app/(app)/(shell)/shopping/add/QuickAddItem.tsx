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
 * unless another was given or picked), then the add field. Once the item is
 * saved: a message saying where it went, and back where the person came from.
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

  function added({ name, existing }: Added) {
    const words = { name: isolate(name), list: isolate(list.name) };
    toast({
      message: existing ? t("quickAdd.alreadyOn", words) : t("quickAdd.added", words),
      tone: existing ? "neutral" : "success",
    });
    router.push(back);
  }

  return (
    <div className="flex flex-col gap-4">
      <Select
        label={t("quickAdd.list")}
        options={lists.map((each) => ({ value: each.id, label: each.name }))}
        value={list.id}
        onChange={(event) => setListId(event.target.value)}
      />
      {/* A new field for each list: its own suggestions. */}
      <AddItemField key={list.id} listId={list.id} tripId={list.tripId} onAdded={added} />
    </div>
  );
}
