"use client";

import { useId } from "react";

import { Pencil } from "../icons";
import { cn } from "../lib/utils";
import type { MemberColor } from "../member-colors";
import { Avatar } from "./Avatar";
import { Checkbox } from "./Checkbox";
import { Chip } from "./Chip";
import { IconButton } from "./IconButton";
import { rowLook } from "./row-styles";
import { UserText } from "./UserText";

export type ShoppingItemPerson = {
  /** Their display name: the avatar's initials and hover title. */
  name: string;
  color: MemberColor;
  photoUrl?: string;
  /** What's shown beside the avatar, already translated, e.g. "Added by Dana". */
  label: string;
};

type Mode =
  | {
      /** The list: the whole row is a button that opens the item, named by everything on it. */
      mode: "list";
      checked?: undefined;
      onCheckedChange?: undefined;
      openLabel?: undefined;
    }
  | {
      /** Shopping mode: the large checkbox, and a button that opens the item. */
      mode: "shop";
      checked: boolean;
      onCheckedChange: (checked: boolean) => void;
      /** The open button's name, already translated, e.g. "Edit Milk". */
      openLabel: string;
    };

export type ShoppingItemRowProps = Mode & {
  /** The item's name, as typed. */
  name: string;
  /** Free text, e.g. "2" or "1 kg", as typed. */
  quantity?: string | null;
  note?: string | null;
  /** Shown as a chip when given, already translated: "Not-must". */
  notMustLabel?: string;
  /** Shown as a chip when given, already translated: "Carried over". */
  carriedOverLabel?: string;
  /** On the list: shown as a chip when given, already translated: "In the cart" (checked in shopping mode). */
  inCartLabel?: string;
  /** Who added it. */
  addedBy?: ShoppingItemPerson;
  /** Opens the item (its quantity, note and group). */
  onOpen: () => void;
  disabled?: boolean;
};

/**
 * One item of a shopping list (spec 005, AC-2.1; research R12): its name,
 * quantity and note, "in the cart", "not-must" and "carried over" chips, and
 * who added it.
 * On the list the whole row opens the item; in shopping mode the large
 * checkbox (56 × 56, named by the item) ticks it, and a pencil button opens
 * it. Typed text keeps its own direction; the row is laid out with start and
 * end only, so it mirrors in Hebrew.
 */
export function ShoppingItemRow(props: ShoppingItemRowProps) {
  const { name, quantity, note, notMustLabel, carriedOverLabel, inCartLabel, addedBy, onOpen } =
    props;
  const detailsId = useId();
  const disabled = props.disabled ?? false;
  const chips = [inCartLabel, notMustLabel, carriedOverLabel].filter(
    (chip): chip is string => !!chip,
  );

  const details =
    quantity || note || chips.length > 0 || addedBy ? (
      <span id={detailsId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {quantity ? (
          <span className="text-caption font-medium text-foreground">
            <UserText>{quantity}</UserText>
          </span>
        ) : null}
        {note ? (
          <span className="min-w-0 text-caption break-words text-muted-foreground">
            <UserText>{note}</UserText>
          </span>
        ) : null}
        {chips.map((chip) => (
          <Chip key={chip} tone="neutral">
            {chip}
          </Chip>
        ))}
        {addedBy ? (
          <span className="flex min-w-0 items-center gap-1">
            {/* Screen readers hear the label ("Added by Dana"), not the avatar's name again. */}
            <span aria-hidden="true" className="shrink-0">
              <Avatar
                size="sm"
                name={addedBy.name}
                color={addedBy.color}
                photoUrl={addedBy.photoUrl}
              />
            </span>
            <span className="min-w-0 truncate text-caption text-muted-foreground">
              <UserText truncate>{addedBy.label}</UserText>
            </span>
          </span>
        ) : null}
      </span>
    ) : null;

  if (props.mode === "list") {
    return (
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        className={cn(
          "flex min-h-11 w-full flex-col items-start gap-1 rounded-md px-1 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          rowLook,
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <span className="max-w-full text-body break-words text-foreground">
          <UserText>{name}</UserText>
        </span>
        {details}
      </button>
    );
  }

  return (
    <div className="flex items-start gap-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Screen readers hear the name, then the quantity, note and marks. */}
        <Checkbox
          checked={props.checked}
          onCheckedChange={props.onCheckedChange}
          label={name}
          size="lg"
          disabled={disabled}
          userText
          describedBy={details ? detailsId : undefined}
        />
        {/* Lined up under the name: the box's 56 px tap area less its pull to the start. */}
        {/* Not dimmed when disabled: faded small text would fail the contrast check. */}
        {details ? <div className="-mt-2 ps-10.5 pb-2">{details}</div> : null}
      </div>
      <IconButton icon={Pencil} label={props.openLabel} onClick={onOpen} disabled={disabled} />
    </div>
  );
}
