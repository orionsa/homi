"use client";

import { useTranslations } from "next-intl";
import { useState, type KeyboardEvent } from "react";

import { Avatar, Button, Checkbox, Chip, Input, Plus, type MemberColor } from "@/ui";

export type PickerMember = {
  id: string;
  /** Their full name, for the avatar. */
  name: string;
  /** Their first name, or full name when it repeats. */
  label: string;
  color: MemberColor;
  photoUrl?: string;
};

/**
 * Who takes part in an event (spec 007, AC-6.2): any of the house's
 * members, kids included, each with their photo or initials in their
 * colour; and guests, typed by name (up to 60 characters), who have no
 * account. The choices are sent with the form as `participants` and
 * `guests`.
 */
export function ParticipantsPicker({
  members,
  participants,
  guests,
}: {
  members: readonly PickerMember[];
  /** Member ids chosen at first. */
  participants: readonly string[];
  /** Guests' names at first. */
  guests: readonly string[];
}) {
  const t = useTranslations("events.form");
  const [chosen, setChosen] = useState<string[]>([...participants]);
  const [guestList, setGuestList] = useState<string[]>([...guests]);
  const [typed, setTyped] = useState("");

  function addGuest() {
    const name = typed.trim().replace(/\s+/g, " ");
    if (!name) return;
    setGuestList((was) => (was.includes(name) ? was : [...was, name]));
    setTyped("");
  }

  function addOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    // Enter adds the guest instead of sending the form.
    if (event.key === "Enter") {
      event.preventDefault();
      addGuest();
    }
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-start text-label font-medium text-foreground">
        {t("participants")}
      </legend>
      <ul className="flex flex-col gap-1">
        {members.map((member) => (
          <li key={member.id} className="flex items-center gap-2">
            <span aria-hidden="true" className="shrink-0">
              <Avatar
                size="sm"
                name={member.name}
                color={member.color}
                photoUrl={member.photoUrl}
              />
            </span>
            <Checkbox
              label={member.label}
              userText
              checked={chosen.includes(member.id)}
              onCheckedChange={(checked) =>
                setChosen((was) =>
                  checked ? [...was, member.id] : was.filter((id) => id !== member.id),
                )
              }
            />
          </li>
        ))}
      </ul>
      {chosen.map((id) => (
        <input key={id} type="hidden" name="participants" value={id} />
      ))}

      <div className="flex flex-col gap-2">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input
              label={t("guestName")}
              value={typed}
              maxLength={60}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={addOnEnter}
            />
          </div>
          <Button variant="secondary" icon={Plus} onClick={addGuest}>
            {t("addGuest")}
          </Button>
        </div>
        {guestList.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label={t("guests")}>
            {guestList.map((name) => (
              <li key={name}>
                <Chip
                  tone="neutral"
                  userText
                  onRemove={() => setGuestList((was) => was.filter((each) => each !== name))}
                  removeLabel={t("removeGuest", { name })}
                >
                  {name}
                </Chip>
              </li>
            ))}
          </ul>
        ) : null}
        {guestList.map((name) => (
          <input key={name} type="hidden" name="guests" value={name} />
        ))}
      </div>
    </fieldset>
  );
}
