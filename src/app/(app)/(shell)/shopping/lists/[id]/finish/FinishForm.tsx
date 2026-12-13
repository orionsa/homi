"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { formatMoney, isolate } from "@/lib/format";
import {
  AmountInput,
  Button,
  Card,
  Checkbox,
  Combobox,
  Dialog,
  Select,
  Text,
  toast,
  type ComboboxChoice,
  type SelectOption,
} from "@/ui";

import { useNotSaved } from "../not-saved";
import { finishTripAction } from "./actions";

type Choice = { id: string; name: string };

/**
 * The finish form (spec 005, AC-2.4–2.7, AC-2.9; research R4). The store,
 * both amounts (0 allowed), the category, "paid by you" and today; then the
 * unchecked items, all ticked to carry over. Both amounts 0 asks first
 * (AC-2.6). Saved as one change; afterwards the new list, with a message.
 * If someone finished first, it says so and links to the new list.
 */
export function FinishForm({
  listId,
  tripId,
  listTitle,
  stores,
  category,
  categoryOptions,
  today,
  unchecked,
}: {
  listId: string;
  tripId: string;
  listTitle: string;
  stores: Choice[];
  /** The list's category; null when it has none, and one is chosen here. */
  category: Choice | null;
  categoryOptions: SelectOption[];
  /** Today in the house's time zone, as shown: "13/12/2026". */
  today: string;
  unchecked: Choice[];
}) {
  const t = useTranslations("shopping.finish");
  const amountErrors = useTranslations("amountErrors");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [store, setStore] = useState<ComboboxChoice[]>([]);
  const [must, setMust] = useState<number | null>(null);
  const [notMust, setNotMust] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState(category?.id ?? "");
  const [carry, setCarry] = useState(() => new Set(unchecked.map((item) => item.id)));
  const [errors, setErrors] = useState<{ store?: string; category?: string }>({});
  const [askNoCost, setAskNoCost] = useState(false);
  const [saving, setSaving] = useState(false);
  const [alreadyFinished, setAlreadyFinished] = useState(false);
  const listHref = `/shopping/lists/${listId}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing = {
      store: store.length === 0 ? t("storeRequired") : undefined,
      category: categoryId === "" ? t("categoryRequired") : undefined,
    };
    setErrors(missing);
    // The amount fields say what's wrong with them; nothing is sent until both are right.
    if (missing.store || missing.category || must === null || notMust === null) return;
    if (must === 0 && notMust === 0) {
      setAskNoCost(true);
      return;
    }
    void save();
  }

  async function save() {
    const chosen = store[0];
    if (!chosen || must === null || notMust === null || saving) return;
    setSaving(true);
    try {
      const result = await finishTripAction(listId, {
        tripId,
        ...(chosen.id === null ? { newStoreName: chosen.name } : { storeId: chosen.id }),
        // Whole agorot, as AmountInput read them (never a fraction).
        mustAmount: must,
        notMustAmount: notMust,
        ...(category ? {} : { categoryId }),
        carryOverItemIds: unchecked.filter((item) => carry.has(item.id)).map((item) => item.id),
      });
      if ("error" in result) {
        if (result.error.code === "already-finished") setAlreadyFinished(true);
        else notSaved(() => void save(), result.error.code);
        setSaving(false);
        return;
      }
      const total = must + notMust;
      toast({
        message:
          total === 0
            ? t("doneNoCost", { list: isolate(listTitle) })
            : t("done", { list: isolate(listTitle), amount: formatMoney(total) }),
        tone: "success",
      });
      // The list's next trip; the form stays blocked while the screen changes.
      router.push(listHref);
    } catch {
      notSaved(() => void save());
      setSaving(false);
    }
  }

  if (alreadyFinished) {
    return (
      <Card as="section" labelledBy="finish-already">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2" id="finish-already">
            {t("alreadyFinished")}
          </Text>
          <Text tone="muted">{t("alreadyFinishedText")}</Text>
          <div>
            <Button href={listHref}>{t("toNewList")}</Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Combobox
          label={t("store")}
          options={stores}
          value={store}
          onChange={(value) => {
            setStore(value);
            setErrors((shown) => ({ ...shown, store: undefined }));
          }}
          createLabel={(name) => t("storeCreate", { name: isolate(name) })}
          removeLabel={(name) => t("storeRemove", { name })}
          maxLength={40}
        />
        <div role="alert">
          {errors.store ? (
            <Text tone="danger" variant="caption">
              {errors.store}
            </Text>
          ) : null}
        </div>
      </div>
      <AmountInput
        label={t("must")}
        hint={t("mustHint")}
        errorMessage={(reason) => amountErrors(reason)}
        onValueChange={setMust}
        required
        allowZero
      />
      <AmountInput
        label={t("notMust")}
        hint={t("notMustHint")}
        errorMessage={(reason) => amountErrors(reason)}
        onValueChange={setNotMust}
        required
        allowZero
      />
      {category ? (
        <div className="flex flex-col gap-1">
          <Text variant="label" tone="muted">
            {t("category")}
          </Text>
          <Text>{category.name}</Text>
        </div>
      ) : (
        <Select
          label={t("category")}
          hint={t("categoryHint")}
          options={[{ value: "", label: t("categoryChoose") }, ...categoryOptions]}
          value={categoryId}
          error={errors.category}
          onChange={(event) => {
            setCategoryId(event.target.value);
            setErrors((shown) => ({ ...shown, category: undefined }));
          }}
        />
      )}
      <Text tone="muted">{t("paidBy", { date: today })}</Text>

      {unchecked.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <Text as="legend" variant="label">
            {t("carryTitle")}
          </Text>
          <Text tone="muted" variant="caption">
            {t("carryText")}
          </Text>
          {unchecked.map((item) => (
            <Checkbox
              key={item.id}
              label={item.name}
              userText
              checked={carry.has(item.id)}
              onCheckedChange={(checked) =>
                setCarry((shown) => {
                  const next = new Set(shown);
                  if (checked) next.add(item.id);
                  else next.delete(item.id);
                  return next;
                })
              }
            />
          ))}
        </fieldset>
      ) : null}

      <div>
        <Button type="submit" loading={saving}>
          {t("save")}
        </Button>
      </div>
      <Dialog
        open={askNoCost}
        onOpenChange={setAskNoCost}
        title={t("noCostTitle")}
        description={t("noCostText")}
        confirmLabel={t("noCostConfirm")}
        cancelLabel={t("cancel")}
        onConfirm={() => void save()}
      />
    </form>
  );
}
