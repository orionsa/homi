"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import {
  Button,
  categoryColors,
  ColorPicker,
  EmojiPicker,
  Input,
  Text,
  toast,
  type CategoryColor,
} from "@/ui";

import { addCategoryAction, saveCategoryAction, type CategoryFormState } from "./actions";

/**
 * A category's name, emoji and colour (spec 003, AC-7.2): adding one, or
 * changing one (`categoryId`). The name shows as typed in both languages.
 * Each category has a colour of its own (decision #91): the colours the
 * house's other categories have are offered crossed out.
 */
export function CategoryForm({
  categoryId,
  name = "",
  emoji = null,
  color,
  taken,
}: {
  categoryId?: string;
  name?: string;
  emoji?: string | null;
  color: CategoryColor;
  /** The colours of the house's other categories, hidden ones too. */
  taken: readonly CategoryColor[];
}) {
  const t = useTranslations("money.categoriesPage");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<CategoryFormState, FormData>(
    categoryId ? saveCategoryAction : addCategoryAction,
    null,
  );
  const [chosenEmoji, setChosenEmoji] = useState<string | null>(emoji);
  const [chosenColor, setChosenColor] = useState<CategoryColor>(color);
  // After a category is added, the page sends the next free colour: the form
  // starts again with it, and with no emoji chosen.
  const [offeredColor, setOfferedColor] = useState<CategoryColor>(color);
  if (offeredColor !== color) {
    setOfferedColor(color);
    setChosenColor(color);
    setChosenEmoji(emoji);
  }
  const [emojiMissing, setEmojiMissing] = useState(false);
  const handled = useRef<unknown>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: categoryId ? t("saved") : t("added"), tone: "success" });
      // Adding: the form empties for the next one, and the list above shows
      // the new one. After a refusal it keeps what was typed (it is sent with
      // sendKeepingValues, so React doesn't empty it by itself).
      if (categoryId) router.push(state.to);
      else {
        formRef.current?.reset();
        router.refresh();
      }
    }
  }, [state, router, t, categoryId]);

  const error = state && "error" in state ? state.error : null;
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={(event) => {
        setEmojiMissing(chosenEmoji === null);
        if (chosenEmoji === null) {
          event.preventDefault();
          return;
        }
        sendKeepingValues(event, action);
      }}
      className="flex flex-col gap-6"
    >
      {categoryId ? (
        <>
          <input type="hidden" name="categoryId" value={categoryId} />
          <input type="hidden" name="initial_name" value={name} />
        </>
      ) : null}
      <Input label={t("name")} name="name" defaultValue={name} maxLength={30} required />
      <div className="flex flex-col gap-1">
        <EmojiPicker
          legend={t("emoji")}
          value={chosenEmoji}
          onChange={(next) => {
            setChosenEmoji(next);
            setEmojiMissing(false);
          }}
          name="emoji"
          noneLabel={t("noEmoji")}
          otherLabel={t("otherEmoji")}
          invalidMessage={t("oneEmoji")}
        />
        {emojiMissing ? (
          <div role="alert">
            <Text tone="danger" variant="caption">
              {t("chooseEmoji")}
            </Text>
          </div>
        ) : null}
      </div>
      <ColorPicker
        legend={t("color")}
        value={chosenColor}
        onChange={setChosenColor}
        colorName={(number) => t("colorName", { number })}
        colors={categoryColors}
        taken={taken}
        takenName={(number) => t("colorTaken", { number })}
        name="color"
      />
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <Button
        type="submit"
        variant={categoryId ? "primary" : "secondary"}
        loading={pending}
        fullWidth
      >
        {categoryId ? t("save") : t("add")}
      </Button>
    </form>
  );
}
