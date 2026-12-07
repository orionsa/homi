"use client";

import { useId, useState } from "react";

import { HOUSE_EMOJIS, isSingleEmoji } from "@/lib/emoji";

import { cn } from "../lib/utils";
import { Input } from "./Input";

export type EmojiPickerProps = {
  /** Shown above the emojis, and the group's name for screen readers. */
  legend: string;
  /** The chosen emoji, or null for none. */
  value: string | null;
  onChange: (emoji: string | null) => void;
  /** The "no emoji" choice, for example "None". */
  noneLabel: string;
  /** The label of the field for typing any other emoji. */
  otherLabel: string;
  /** Shown under that field when what's typed isn't one emoji. */
  invalidMessage: string;
  /** For forms: the chosen emoji (empty for none) is sent under this name. */
  name?: string;
  disabled?: boolean;
};

/**
 * The house emoji (spec 002, T007; research R12): "none", 24 suggestions, or
 * any single emoji typed with the phone's emoji keyboard. Native radio
 * buttons, so arrow keys move between the suggestions.
 */
export function EmojiPicker({
  legend,
  value,
  onChange,
  noneLabel,
  otherLabel,
  invalidMessage,
  name,
  disabled = false,
}: EmojiPickerProps) {
  const groupName = useId();
  const suggested = value !== null && (HOUSE_EMOJIS as readonly string[]).includes(value);
  const [typed, setTyped] = useState(value !== null && !suggested ? value : "");
  const typedIsInvalid = typed !== "" && !isSingleEmoji(typed);

  const choice = (key: string, label: string, emoji: string | null, content: string) => {
    const chosen = value === emoji;
    return (
      <label key={key} className="flex size-11 cursor-pointer items-center justify-center">
        <input
          type="radio"
          name={groupName}
          checked={chosen}
          onChange={() => {
            setTyped("");
            onChange(emoji);
          }}
          aria-label={label}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={cn(
            "flex size-10 items-center justify-center rounded-lg text-title peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
            chosen ? "bg-muted ring-2 ring-accent" : "hover:bg-muted",
          )}
        >
          {content}
        </span>
      </label>
    );
  };

  return (
    <fieldset
      disabled={disabled}
      className={cn("flex w-full flex-col gap-3", disabled && "opacity-50")}
    >
      <legend className="mb-2 text-start text-label font-medium text-foreground">{legend}</legend>
      {name ? <input type="hidden" name={name} value={value ?? ""} /> : null}
      <div className="grid grid-cols-6 justify-items-center gap-1">
        {choice("none", noneLabel, null, "—")}
        {HOUSE_EMOJIS.map((emoji) => choice(emoji, emoji, emoji, emoji))}
      </div>
      <Input
        label={otherLabel}
        value={typed}
        maxLength={16}
        error={typedIsInvalid ? invalidMessage : undefined}
        onChange={(event) => {
          const text = event.target.value;
          setTyped(text);
          if (isSingleEmoji(text)) onChange(text);
        }}
      />
    </fieldset>
  );
}
