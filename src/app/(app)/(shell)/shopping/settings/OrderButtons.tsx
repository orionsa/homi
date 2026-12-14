"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { ChevronDown, ChevronUp, IconButton } from "@/ui";

import { useNotSaved } from "../lists/[id]/not-saved";
import type { ShoppingActionError } from "../lists/[id]/actions";

/**
 * Up and down for one row of an order: the lists in Shopping settings, or a
 * list's regular items (spec 005, AC-3.1, AC-3.5). Keyboard-friendly: the
 * buttons stay usable while a move is saved (a press meanwhile is ignored),
 * the focus stays on the button pressed as the row moves (or goes to the
 * other one at an end), and the new place is announced.
 */
export function OrderButtons({
  name,
  place,
  count,
  move,
}: {
  name: string;
  /** 1-based, as shown. */
  place: number;
  count: number;
  move: (by: -1 | 1) => Promise<null | ShoppingActionError>;
}) {
  const t = useTranslations("shopping.settings");
  const notSaved = useNotSaved();
  const [, startTransition] = useTransition();
  const busy = useRef(false);
  const wanted = useRef<"up" | "down" | null>(null);
  const id = useId();
  const [said, setSaid] = useState("");

  // Once the row is in its new place: the focus back on the button pressed,
  // or the other one when it reached an end; and its place said.
  useEffect(() => {
    const press = wanted.current;
    if (!press) return;
    wanted.current = null;
    const atEnd = press === "up" ? place === 1 : place === count;
    const target = (press === "up") !== atEnd ? "up" : "down";
    document.getElementById(`${id}-${target}`)?.focus();
    setSaid(t("movedTo", { name, place, count }));
  }, [place, count, name, t, id]);

  const press = (by: -1 | 1) => {
    if (busy.current) return;
    busy.current = true;
    startTransition(async () => {
      try {
        const result = await move(by);
        if (result) notSaved(() => press(by), result.error.code);
        else wanted.current = by === -1 ? "up" : "down";
      } catch {
        notSaved(() => press(by));
      } finally {
        busy.current = false;
      }
    });
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton
        id={`${id}-up`}
        icon={ChevronUp}
        label={t("moveUp", { name })}
        variant="ghost"
        disabled={place === 1}
        onClick={() => press(-1)}
      />
      <IconButton
        id={`${id}-down`}
        icon={ChevronDown}
        label={t("moveDown", { name })}
        variant="ghost"
        disabled={place === count}
        onClick={() => press(1)}
      />
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
    </div>
  );
}
