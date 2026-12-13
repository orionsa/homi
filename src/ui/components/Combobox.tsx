"use client";

import { useId, useState, type KeyboardEvent } from "react";

import { Plus } from "../icons";
import { cn } from "../lib/utils";
import { Chip } from "./Chip";
import { UserText } from "./UserText";

/** A choice: one of the house's own (with its id), or a new name to create when the form is saved. */
export type ComboboxChoice = { id: string; name: string } | { id: null; name: string };

export type ComboboxProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  /** What can be suggested: the house's stores or tags, by name. */
  options: readonly { id: string; name: string }[];
  /** What's chosen now. With `multiple` off, at most one. */
  value: readonly ComboboxChoice[];
  onChange: (value: ComboboxChoice[]) => void;
  /** Several choices (tags) or one (a store). */
  multiple?: boolean;
  /**
   * The suggestion that creates a new one: `Create "${name}"`. Wrap the name
   * with `isolate()` (src/lib/format.ts) so a name in the other language keeps its order.
   */
  createLabel: (name: string) => string;
  /** The name of a chosen one's remove button: `Remove ${name}`. */
  removeLabel: (name: string) => string;
  /** The longest name that can be created (the database's limit). */
  maxLength: number;
  /**
   * For forms: each chosen one's id is sent under this name, and each new
   * name under `${name}New`.
   */
  name?: string;
  hint?: string;
  /** What's wrong, shown under the field and tied to it (aria-invalid). */
  error?: string;
  /** The text field's id, for focusing it from a form. */
  id?: string;
  disabled?: boolean;
  /** Told each time the typed text changes, to load suggestions for it (shopping items, spec 005). */
  onTextChange?: (text: string) => void;
  /**
   * Leaving the field with a name typed keeps it as a choice (default). Off
   * for a field that acts at once, such as adding a shopping item: leaving
   * it then does nothing.
   */
  keepTypedOnBlur?: boolean;
  /**
   * "Create" comes first, so Enter adds what was typed; the arrow keys reach
   * the suggestions (adding a shopping item, spec 005 AC-1.3).
   */
  createFirst?: boolean;
  /** How many suggestions are shown at once (default 6). */
  maxSuggestions?: number;
};

/** How many suggestions are shown at once, unless the field says otherwise. */
const MAX_SUGGESTIONS = 6;

/** A name as the finance module stores it: spaces around it removed, inner runs made one. */
function tidy(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/**
 * What the list offers for the typed text: the house's names that contain it
 * (ignoring case), leaving out the chosen ones, at most six; then "Create" for
 * a typed name the house doesn't have yet. With `createFirst`, Enter always
 * means what was typed: "Create" is first, or, when the typed name is one of
 * the suggestions, that suggestion is (spec 005, AC-1.3).
 */
export function comboboxItems(
  options: readonly { id: string; name: string }[],
  value: readonly ComboboxChoice[],
  text: string,
  {
    createFirst = false,
    maxSuggestions = MAX_SUGGESTIONS,
  }: { createFirst?: boolean; maxSuggestions?: number } = {},
): ComboboxChoice[] {
  const typed = tidy(text);
  const chosenNames = value.map((choice) => choice.name);
  const suggestions: ComboboxChoice[] = options
    .filter((option) => !chosenNames.some((chosen) => same(chosen, option.name)))
    .filter((option) => option.name.toLocaleLowerCase().includes(typed.toLocaleLowerCase()))
    .slice(0, maxSuggestions);
  // "Create" only for a name that isn't one of the house's already, or chosen.
  const canCreate =
    typed !== "" &&
    !options.some((option) => same(option.name, typed)) &&
    !chosenNames.some((chosen) => same(chosen, typed));
  if (!canCreate) {
    if (!createFirst) return suggestions;
    const exact = suggestions.findIndex((suggestion) => same(suggestion.name, typed));
    if (exact <= 0) return suggestions;
    return [suggestions[exact]!, ...suggestions.filter((_, index) => index !== exact)];
  }
  const create: ComboboxChoice = { id: null, name: typed };
  return createFirst ? [create, ...suggestions] : [...suggestions, create];
}

/**
 * A field that suggests from a list as the person types, or creates a new one
 * (spec 003, research R15): tags on an expense (several) and its store (one).
 * Chosen ones are chips with a remove button.
 *
 * Built on the WAI-ARIA combobox pattern: the field is a `combobox` that
 * controls a `listbox` of suggestions. The arrow keys move through the
 * suggestions while the focus stays in the field; Enter picks one; Escape
 * closes the list. A tap picks one too.
 */
export function Combobox({
  label,
  options,
  value,
  onChange,
  multiple = false,
  createLabel,
  removeLabel,
  maxLength,
  name,
  hint,
  error,
  id: givenId,
  disabled = false,
  onTextChange,
  keepTypedOnBlur = true,
  createFirst = false,
  maxSuggestions,
}: ComboboxProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const items = comboboxItems(options, value, text, { createFirst, maxSuggestions });
  const expanded = open && items.length > 0;
  const activeIndex = Math.min(active, items.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  function pick(choice: ComboboxChoice) {
    onChange(multiple ? [...value, choice] : [choice]);
    setText("");
    onTextChange?.("");
    setActive(0);
    setOpen(multiple);
  }

  /**
   * Leaving the field with a name typed but not picked keeps it: the house's
   * own when the name matches one, otherwise a new one. Otherwise a store
   * typed before tapping Save would be lost without a word.
   */
  function keepTyped() {
    setOpen(false);
    if (!keepTypedOnBlur) return;
    const typed = tidy(text);
    if (typed === "") return;
    setText("");
    if (value.some((choice) => same(choice.name, typed))) return;
    const existing = options.find((option) => same(option.name, typed));
    const choice: ComboboxChoice = existing ?? { id: null, name: typed };
    onChange(multiple ? [...value, choice] : [choice]);
  }

  function remove(index: number) {
    onChange(value.filter((_, at) => at !== index));
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter while a keyboard is still composing a word (some languages) belongs to that keyboard.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) {
        setOpen(true);
        setActive(event.key === "ArrowUp" ? items.length - 1 : 0);
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + items.length) % items.length);
    } else if (event.key === "Enter" && expanded) {
      // Picks the suggestion instead of sending the form.
      event.preventDefault();
      pick(items[activeIndex]!);
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Backspace" && text === "" && value.length > 0) {
      remove(value.length - 1);
    }
  }

  return (
    <div className={cn("relative flex flex-col gap-1.5", disabled && "opacity-50")}>
      <label htmlFor={id} className="text-start text-label font-medium text-foreground">
        {label}
      </label>
      <div
        className={`flex min-h-12 flex-wrap items-center gap-1 rounded-lg border ${error ? "border-danger" : "border-input"} bg-card px-2 py-1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring`}
      >
        {value.map((choice, index) => {
          const key = `${choice.id ?? "new"}-${choice.name}`;
          const icon = choice.id === null ? Plus : undefined;
          // A disabled field shows its choices without remove buttons.
          return disabled ? (
            <Chip key={key} icon={icon} userText>
              {choice.name}
            </Chip>
          ) : (
            <Chip
              key={key}
              icon={icon}
              onRemove={() => remove(index)}
              removeLabel={removeLabel(choice.name)}
              userText
            >
              {choice.name}
            </Chip>
          );
        })}
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded ? optionId(activeIndex) : undefined}
          aria-describedby={describedBy || undefined}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          maxLength={maxLength}
          disabled={disabled}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            onTextChange?.(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={keyDown}
          onBlur={keepTyped}
          className="min-h-11 min-w-24 flex-1 bg-transparent px-1 text-body text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
      </div>
      {hint ? (
        <p id={hintId} className="text-start text-caption text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-start text-caption text-danger">
          {error}
        </p>
      ) : null}
      <ul
        id={listId}
        role="listbox"
        aria-label={label}
        hidden={!expanded}
        // Keeps the focus in the field, so the list doesn't close before a tap
        // on a suggestion (or on the list's scrollbar) lands.
        onMouseDown={(event) => event.preventDefault()}
        className="absolute inset-x-0 top-full z-10 mt-1 flex max-h-72 flex-col overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg"
      >
        {items.map((item, index) => (
          <li
            key={`${item.id ?? "new"}-${item.name}`}
            id={optionId(index)}
            role="option"
            aria-selected={index === activeIndex}
            onClick={() => pick(item)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-start text-body text-foreground",
              index === activeIndex && "bg-muted",
            )}
          >
            {item.id === null ? (
              <>
                <Plus aria-hidden="true" focusable="false" className="size-4 shrink-0" />
                <span className="truncate">{createLabel(item.name)}</span>
              </>
            ) : (
              <span className="truncate">
                <UserText>{item.name}</UserText>
              </span>
            )}
          </li>
        ))}
      </ul>
      {name
        ? value.map((choice) =>
            choice.id === null ? (
              <input
                key={`new-${choice.name}`}
                type="hidden"
                name={`${name}New`}
                value={choice.name}
              />
            ) : (
              <input key={choice.id} type="hidden" name={name} value={choice.id} />
            ),
          )
        : null}
    </div>
  );
}
