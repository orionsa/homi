"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type SyntheticEvent,
} from "react";

import { cn } from "../lib/utils";
import { Button } from "./Button";
import { UserText } from "./UserText";

export type SuggestingTextAreaProps = {
  /** Always shown above the field, and its name for screen readers. */
  label: string;
  hint?: string;
  /** What's wrong, shown under the field and tied to it (aria-invalid). */
  error?: string;
  /** The whole text, lines separated by "\n". */
  value: string;
  onChange: (value: string) => void;
  /** Names suggested for the line the cursor is on. */
  suggestions: readonly string[];
  /** A suggestion was picked: its place in `suggestions`, and the line it's for (from 0). */
  onPick: (index: number, line: number) => void;
  /** The text of the line the cursor is on, whenever it changes: to load suggestions for it. */
  onLineChange?: (line: string) => void;
  /** The button under the field. */
  submitLabel: string;
  onSubmit: () => void;
  submitDisabled?: boolean;
  /** While saving: the button shows it and takes no press. The field stays usable. */
  busy?: boolean;
};

/** The most lines shown before the field scrolls inside (`max-h-54` below: 8 lines and the padding). */
const MAX_ROWS = 8;

/** Which line (from 0) a place in the text is on. */
export function lineAt(text: string, position: number): number {
  return text.slice(0, position).split("\n").length - 1;
}

/** The place in the text where a line ends. */
export function endOfLine(text: string, line: number): number {
  return text
    .split("\n")
    .slice(0, line + 1)
    .join("\n").length;
}

/**
 * A text box for many lines, with suggestions for the line the cursor is on
 * and a button under it (spec 014, research R5): adding a whole shopping list.
 * It grows with its lines, then scrolls inside. Enter makes a new line and
 * never submits. The suggestions open below the button, so they don't cover it.
 *
 * The down arrow on the last line moves into the suggestions, while the focus
 * stays in the field: there the arrows move, Enter picks and Escape leaves.
 * Everywhere else the keys do what they do in any text box.
 */
export function SuggestingTextArea({
  label,
  hint,
  error,
  value,
  onChange,
  suggestions,
  onPick,
  onLineChange,
  submitLabel,
  onSubmit,
  submitDisabled = false,
  busy = false,
}: SuggestingTextAreaProps) {
  const id = useId();
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  const field = useRef<HTMLTextAreaElement>(null);
  const [line, setLine] = useState(0);
  const [open, setOpen] = useState(false);
  // The suggestion the arrow keys are on; null while they move in the text.
  const [active, setActive] = useState<number | null>(null);
  // The line last told to `onLineChange`, so moving inside it says nothing.
  const told = useRef("0:");
  // The line just completed: the cursor goes to its end once it's drawn.
  const completed = useRef<number | null>(null);

  const expanded = open && suggestions.length > 0;
  const activeIndex = active === null ? null : Math.min(active, suggestions.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  useLayoutEffect(() => {
    const at = completed.current;
    completed.current = null;
    if (at === null || !field.current || document.activeElement !== field.current) return;
    const end = endOfLine(value, at);
    told.current = `${at}:${value.split("\n")[at] ?? ""}`;
    field.current.setSelectionRange(end, end);
  }, [value]);

  function cursorOn(text: string, position: number) {
    const at = lineAt(text, position);
    const lineText = text.split("\n")[at] ?? "";
    setLine(at);
    if (told.current === `${at}:${lineText}`) return false;
    told.current = `${at}:${lineText}`;
    onLineChange?.(lineText);
    return true;
  }

  function changed(event: ChangeEvent<HTMLTextAreaElement>) {
    completed.current = null;
    onChange(event.target.value);
    // Always told: the same text can be typed again after the field was emptied.
    told.current = "";
    cursorOn(event.target.value, event.target.selectionStart);
    setActive(null);
    setOpen(true);
  }

  /** The cursor moved, by a tap or a key. */
  function moved(event: SyntheticEvent<HTMLTextAreaElement>) {
    const { value: text, selectionStart } = event.currentTarget;
    if (!cursorOn(text, selectionStart)) return;
    setActive(null);
    setOpen(true);
  }

  function pick(index: number) {
    completed.current = line;
    setActive(null);
    setOpen(false);
    onPick(index, line);
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Keys while a keyboard is still composing a word (some languages) belong to that keyboard.
    if (event.nativeEvent.isComposing || !expanded) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setActive(null);
      setOpen(false);
    } else if (activeIndex === null) {
      const { value: text, selectionEnd } = event.currentTarget;
      if (event.key === "ArrowDown" && !text.slice(selectionEnd).includes("\n")) {
        event.preventDefault();
        setActive(0);
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(Math.min(activeIndex + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      // Up from the first one goes back to the text.
      setActive(activeIndex === 0 ? null : activeIndex - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(activeIndex);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-start text-label font-medium text-foreground">
        {label}
      </label>
      <textarea
        ref={field}
        id={id}
        // Browsers that can't size a field by its text use the rows.
        rows={Math.min(value.split("\n").length, MAX_ROWS)}
        dir="auto"
        value={value}
        autoComplete="off"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={expanded && activeIndex !== null ? optionId(activeIndex) : undefined}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : undefined}
        onChange={changed}
        onSelect={moved}
        onKeyDown={keyDown}
        onBlur={() => {
          setActive(null);
          setOpen(false);
        }}
        className={cn(
          "field-sizing-content max-h-54 min-h-12 w-full resize-none overflow-y-auto rounded-lg border bg-card px-3 py-2.5 text-start text-body text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          error ? "border-danger" : "border-input",
        )}
      />
      {hint ? (
        <p id={hintId} className="text-start text-caption text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-start text-caption wrap-anywhere text-danger">
          {error}
        </p>
      ) : null}
      {/* The list hangs from the button's bottom edge, so it never covers it. */}
      <div className="relative mt-1.5">
        <Button
          fullWidth
          loading={busy}
          disabled={submitDisabled}
          onClick={() => {
            onSubmit();
            // Ready for the next lines, with the phone's keyboard still open.
            field.current?.focus();
          }}
        >
          {submitLabel}
        </Button>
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
          {suggestions.map((name, index) => (
            <li
              key={name}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              onClick={() => pick(index)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center rounded-md px-3 text-start text-body text-foreground",
                index === activeIndex && "bg-muted",
              )}
            >
              <span className="truncate">
                <UserText>{name}</UserText>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
