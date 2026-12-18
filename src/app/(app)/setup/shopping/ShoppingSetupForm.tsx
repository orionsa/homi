"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { Button, Card, Checkbox, Input, Select, Text, toast } from "@/ui";

import type { NextStep } from "../next-step";
import { saveShoppingSetupAction } from "./actions";

type Group = { key: string; name: string };
type Suggested = { key: string; name: string; group: string; isNotMust: boolean };
/** A ticked item: its group and quantity can change before saving. */
type Chosen = { group: string; quantity: string };
type Own = Chosen & { id: number; name: string };

/** The same name ignoring case and extra spaces, as the database compares them. */
const sameName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The "Shopping" setup step's form (spec 005, AC-7.1, AC-7.2): the suggested
 * items by group, none ticked; a ticked item shows its quantity and group,
 * which can change; "Your own items" adds more. Save sends only the ticked
 * and added items, then goes on to the next step (or home).
 */
export function ShoppingSetupForm({
  suggested,
  groups,
  next,
}: {
  suggested: readonly Suggested[];
  /** All the groups, in their fixed order, with their names. */
  groups: readonly Group[];
  /** Where to go after saving: the next guided step, or home. */
  next: NextStep;
}) {
  const t = useTranslations("setup.shopping");
  const errors = useTranslations("shoppingErrors");
  const router = useRouter();
  const [chosen, setChosen] = useState<Record<string, Chosen>>({});
  const [own, setOwn] = useState<Own[]>([]);
  const [ownName, setOwnName] = useState("");
  const [ownGroup, setOwnGroup] = useState("other");
  /** Whether the admin chose the own item's group (else a suggested name keeps its own). */
  const [groupPicked, setGroupPicked] = useState(false);
  const ownNameField = useRef<HTMLDivElement>(null);
  const [ownError, setOwnError] = useState<string | undefined>();
  const [nextId, setNextId] = useState(1);
  const [saving, setSaving] = useState(false);

  const groupOptions = groups.map((group) => ({ value: group.key, label: group.name }));

  function tick(item: Suggested, ticked: boolean) {
    setChosen((now) => {
      const next = { ...now };
      if (ticked) next[item.key] = { group: item.group, quantity: "" };
      else delete next[item.key];
      return next;
    });
  }

  function change(key: string, part: Partial<Chosen>) {
    setChosen((now) => ({ ...now, [key]: { ...now[key]!, ...part } }));
  }

  function addOwn(event: FormEvent) {
    event.preventDefault();
    const name = ownName.trim();
    if (name === "") return;
    const taken =
      suggested.some((item) => chosen[item.key] && sameName(item.name, name)) ||
      own.some((item) => sameName(item.name, name));
    if (taken) {
      setOwnError(t("ownTaken"));
      return;
    }
    // A suggested item typed in by hand is ticked rather than added twice.
    const match = suggested.find((item) => sameName(item.name, name));
    if (match) {
      setChosen((now) => ({
        ...now,
        [match.key]: { group: groupPicked ? ownGroup : match.group, quantity: "" },
      }));
    } else {
      setOwn((now) => [...now, { id: nextId, name, group: ownGroup, quantity: "" }]);
      setNextId((id) => id + 1);
    }
    setOwnName("");
    setOwnError(undefined);
    setOwnGroup("other");
    setGroupPicked(false);
  }

  async function save() {
    const items = [
      ...suggested.flatMap((item) => {
        const picked = chosen[item.key];
        return picked
          ? [
              {
                name: item.name,
                group: picked.group,
                quantity: picked.quantity,
                isNotMust: item.isNotMust,
              },
            ]
          : [];
      }),
      ...own.map((item) => ({
        name: item.name,
        group: item.group,
        quantity: item.quantity,
        isNotMust: false,
      })),
    ];
    setSaving(true);
    try {
      const result = await saveShoppingSetupAction(items);
      if (result) {
        toast({ message: errors(result.error.code), tone: "danger" });
        return;
      }
      toast({ message: t("saved"), tone: "success" });
      router.push(next);
    } catch {
      toast({ message: errors("invalid"), tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  /** A ticked item's quantity and group. */
  const details = (name: string, value: Chosen, onChange: (part: Partial<Chosen>) => void) => (
    <div className="flex flex-col gap-3 ps-8 pb-2">
      <Input
        label={t("quantity", { name })}
        value={value.quantity}
        maxLength={20}
        onChange={(event) => onChange({ quantity: event.target.value })}
      />
      <Select
        label={t("group", { name })}
        value={value.group}
        options={groupOptions}
        onChange={(event) => onChange({ group: event.target.value })}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => {
        const items = suggested.filter((item) => item.group === group.key);
        if (items.length === 0) return null;
        const headingId = `setup-group-${group.key}`;
        return (
          <Card key={group.key} as="section" labelledBy={headingId}>
            <div className="flex flex-col gap-1">
              <Text variant="subtitle" as="h2" id={headingId}>
                {group.name}
              </Text>
              {items.map((item) => {
                const picked = chosen[item.key];
                return (
                  <div key={item.key} className="flex flex-col">
                    <Checkbox
                      checked={picked !== undefined}
                      onCheckedChange={(ticked) => tick(item, ticked)}
                      label={item.isNotMust ? t("notMust", { name: item.name }) : item.name}
                    />
                    {picked ? details(item.name, picked, (part) => change(item.key, part)) : null}
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}

      <Card as="section" labelledBy="setup-own">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2" id="setup-own">
            {t("ownTitle")}
          </Text>
          {own.map((item) => (
            <div key={item.id} className="flex flex-col">
              <Checkbox
                checked
                userText
                onCheckedChange={() => {
                  setOwn((now) => now.filter((each) => each.id !== item.id));
                  // The box goes away: focus moves to the name field below.
                  ownNameField.current?.querySelector("input")?.focus();
                }}
                label={item.name}
              />
              {details(item.name, item, (part) =>
                setOwn((now) =>
                  now.map((each) => (each.id === item.id ? { ...each, ...part } : each)),
                ),
              )}
            </div>
          ))}
          <form onSubmit={addOwn} className="flex flex-col gap-3" noValidate>
            <div ref={ownNameField}>
              <Input
                label={t("ownName")}
                value={ownName}
                maxLength={60}
                error={ownError}
                onChange={(event) => {
                  setOwnName(event.target.value);
                  setOwnError(undefined);
                }}
              />
            </div>
            <Select
              label={t("ownGroup")}
              value={ownGroup}
              options={groupOptions}
              onChange={(event) => {
                setOwnGroup(event.target.value);
                setGroupPicked(true);
              }}
            />
            <Button type="submit" variant="secondary">
              {t("addOwn")}
            </Button>
          </form>
        </div>
      </Card>

      <Button loading={saving} fullWidth onClick={() => void save()}>
        {t("save")}
      </Button>
    </div>
  );
}
