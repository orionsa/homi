"use client";

import { useTranslations } from "next-intl";
import { createContext, useContext, useState, type ReactNode } from "react";

import { itemLines } from "@/lib/item-lines";
import { Card, Text } from "@/ui";

type TypedText = {
  text: string;
  setText: (text: string) => void;
  /** There is a keeper, so the text outlives the add field. */
  kept: boolean;
};

const TypedTextContext = createContext<TypedText | null>(null);

/**
 * Keeps what's typed in a list's add field while the screen changes to "This
 * list was deleted" or "finished" (spec 014, AC-3.6). It goes around both, so
 * the text outlives the field. It's only in this browser's memory, and gone
 * once the person leaves the screen. Give it the list's id as its `key`, so
 * one list's text never shows on another.
 */
export function TypedTextKeeper({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  return <TypedTextContext value={{ text, setText, kept: true }}>{children}</TypedTextContext>;
}

/** The add field's text: the keeper's, or the field's own where there is none (quick add). */
export function useTypedText(): TypedText {
  const [text, setText] = useState("");
  return useContext(TypedTextContext) ?? { text, setText, kept: false };
}

/** What was typed and not added, to copy; nothing when no item was typed. */
export function TypedTextToCopy() {
  const t = useTranslations("shopping");
  const { text } = useTypedText();
  if (itemLines(text).length === 0) return null;
  return (
    <Card>
      <Text variant="label" as="h3">
        {t("ended.typed")}
      </Text>
      <Text userText>
        {/* Each line keeps its own direction, as in the field: "2 pita bread" under "חלב". */}
        <span className="[unicode-bidi:plaintext] break-words whitespace-pre-wrap">{text}</span>
      </Text>
    </Card>
  );
}
