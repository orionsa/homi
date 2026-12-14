"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { formatMoney, isolate } from "@/lib/format";
import {
  AmountInput,
  Button,
  Card,
  Checkbox,
  Combobox,
  Input,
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
 * both amounts (either may be 0, not both: AC-2.6), each expense's
 * description (starting on "Shopping" and "Shopping extras"), the category,
 * "paid by you" and today; then the unchecked items, all ticked to carry
 * over. Saved as one change; afterwards the new list, with a message.
 * If someone finished first, it says so and links to the new list.
 *
 * Carry-over keeps the items the adult *unticked*, not the ticked ones: an
 * item added while the form is open (the page refreshes live) arrives ticked,
 * like the rest (FR-010).
 *
 * The form stays with the trip it was opened for: when the page refreshes
 * onto a newer trip (someone finished this one), it says so (AC-2.9).
 *
 * A quick list (AC-4.3) chooses its category, starting on Supermarket; its
 * ticked unchecked items go to the recurring list chosen here, Supermarket
 * first, or nowhere. It has no next list: afterwards Shopping, where it's gone.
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
  canFinish,
  nothingChecked,
  notGoing,
  quick,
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
  /** Something is checked; otherwise `nothingChecked` is shown instead of the form. */
  canFinish: boolean;
  nothingChecked: ReactNode;
  /**
   * Shown instead of the form when the caller isn't the one going shopping
   * (AC-2.4); null when they are. A trip finished meanwhile is said first.
   */
  notGoing: ReactNode;
  /** For a quick list: the category to start on and the recurring lists, Supermarket first. */
  quick?: { categoryId: string; lists: Choice[] };
}) {
  const t = useTranslations("shopping.finish");
  const amountErrors = useTranslations("amountErrors");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [store, setStore] = useState<ComboboxChoice[]>([]);
  const [must, setMust] = useState<number | null>(null);
  const [notMust, setNotMust] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState(category?.id ?? quick?.categoryId ?? "");
  const [moveTo, setMoveTo] = useState(quick?.lists[0]?.id ?? "");
  const [leftBehind, setLeftBehind] = useState<ReadonlySet<string>>(() => new Set());
  const [mustDescription, setMustDescription] = useState(() => t("mustDescriptionDefault"));
  const [notMustDescription, setNotMustDescription] = useState(() =>
    t("notMustDescriptionDefault"),
  );
  const [errors, setErrors] = useState<{ store?: string; category?: string }>({});
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  /** "mine" when a retry after a lost answer finds it finished: maybe by this phone. */
  const [alreadyFinished, setAlreadyFinished] = useState<false | "other" | "maybeMine">(false);
  const answerLost = useRef(false);
  const [openedFor] = useState(tripId);
  const finishedMeanwhile = tripId !== openedFor;
  const told = alreadyFinished || (finishedMeanwhile ? "other" : false);
  const alreadyHeading = useRef<HTMLHeadingElement>(null);
  // A quick list has no next list to go to; Shopping, where it's gone, instead.
  const afterHref = quick ? "/shopping" : `/shopping/lists/${listId}`;

  // The values as they are now, for "Try again" after a lost answer.
  const saveNow = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
    saveNow.current = save;
  });
  const retry = () => void saveNow.current();

  useEffect(() => {
    if (told) alreadyHeading.current?.focus();
  }, [told]);

  async function save() {
    const chosen = store[0];
    if (!chosen || must === null || notMust === null || saving) return;
    const carried = unchecked.filter((item) => !leftBehind.has(item.id)).map((item) => item.id);
    setSaving(true);
    try {
      const result = await finishTripAction(listId, {
        tripId: openedFor,
        ...(chosen.id === null ? { newStoreName: chosen.name } : { storeId: chosen.id }),
        // Whole agorot, as AmountInput read them (never a fraction).
        mustAmount: must,
        notMustAmount: notMust,
        mustDescription,
        notMustDescription,
        ...(category ? {} : { categoryId }),
        carryOverItemIds: carried,
        ...(quick && moveTo !== "" && carried.length > 0 ? { moveToListId: moveTo } : {}),
      });
      if ("error" in result) {
        if (result.error.code === "already-finished") {
          setAlreadyFinished(answerLost.current ? "maybeMine" : "other");
        } else notSaved(retry, result.error.code);
        setSaving(false);
        return;
      }
      const total = must + notMust;
      const list = isolate(listTitle);
      toast({
        message: quick
          ? t("quickDone", { list, amount: formatMoney(total) })
          : t("done", { list, amount: formatMoney(total) }),
        tone: "success",
      });
      // The list's next trip (or Shopping); the form stays blocked while the screen changes.
      router.push(afterHref);
    } catch {
      // The finish may have been saved even so; a retry then finds it finished.
      answerLost.current = true;
      notSaved(retry);
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing = {
      store: store.length === 0 ? t("storeRequired") : undefined,
      category: categoryId === "" ? t("categoryRequired") : undefined,
    };
    setErrors(missing);
    setSubmitted(true);
    // The amount fields say what's wrong with them; nothing is sent until all is right,
    // and the first field to fix gets the focus. Both 0 is wrong too (AC-2.6).
    const first = missing.store
      ? "finish-store"
      : must === null || zeroTotal(must, notMust)
        ? "finish-must"
        : notMust === null
          ? "finish-not-must"
          : missing.category
            ? "finish-category"
            : null;
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    void save();
  }

  if (told) {
    return (
      <Card as="section" labelledBy="finish-already">
        <div className="flex flex-col gap-3">
          <h2 id="finish-already" ref={alreadyHeading} tabIndex={-1} className="outline-none">
            <Text variant="subtitle" as="span">
              {t("alreadyFinished")}
            </Text>
          </h2>
          <Text tone="muted">
            {told === "maybeMine" ? t("alreadyFinishedMaybeMine") : t("alreadyFinishedText")}
          </Text>
          <div>
            <Button href={afterHref}>{quick ? t("toShopping") : t("toNewList")}</Button>
          </div>
        </div>
      </Card>
    );
  }

  if (notGoing) return notGoing;
  if (!canFinish) return nothingChecked;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Combobox
        id="finish-store"
        label={t("store")}
        options={stores}
        value={store}
        error={errors.store}
        onChange={(value) => {
          setStore(value);
          setErrors((shown) => ({ ...shown, store: undefined }));
        }}
        createLabel={(name) => t("storeCreate", { name: isolate(name) })}
        removeLabel={(name) => t("storeRemove", { name })}
        maxLength={40}
      />
      <AmountInput
        label={t("must")}
        hint={t("mustHint")}
        errorMessage={(reason) => amountErrors(reason)}
        onValueChange={setMust}
        showError={submitted}
        error={submitted && zeroTotal(must, notMust) ? t("zeroTotal") : undefined}
        id="finish-must"
        required
        allowZero
      />
      <AmountInput
        label={t("notMust")}
        hint={t("notMustHint")}
        errorMessage={(reason) => amountErrors(reason)}
        onValueChange={setNotMust}
        showError={submitted}
        id="finish-not-must"
        required
        allowZero
      />
      <Input
        id="finish-must-description"
        label={t("mustDescription")}
        hint={t("descriptionHint")}
        value={mustDescription}
        onChange={(event) => setMustDescription(event.target.value)}
        maxLength={200}
      />
      <Input
        id="finish-not-must-description"
        label={t("notMustDescription")}
        hint={t("descriptionHint")}
        value={notMustDescription}
        onChange={(event) => setNotMustDescription(event.target.value)}
        maxLength={200}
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
          id="finish-category"
          label={t("category")}
          hint={quick ? t("quickCategoryHint") : t("categoryHint")}
          options={
            quick && quick.categoryId !== ""
              ? categoryOptions
              : [{ value: "", label: t("categoryChoose") }, ...categoryOptions]
          }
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
            {quick ? t("quickCarryText") : t("carryText")}
          </Text>
          {unchecked.map((item) => (
            <Checkbox
              key={item.id}
              label={item.name}
              userText
              checked={!leftBehind.has(item.id)}
              onCheckedChange={(checked) =>
                setLeftBehind((shown) => {
                  const next = new Set(shown);
                  if (checked) next.delete(item.id);
                  else next.add(item.id);
                  return next;
                })
              }
            />
          ))}
          {quick ? (
            <Select
              id="finish-move-to"
              label={t("moveTo")}
              options={[
                ...quick.lists.map((each) => ({ value: each.id, label: each.name })),
                { value: "", label: t("moveNowhere") },
              ]}
              value={moveTo}
              onChange={(event) => setMoveTo(event.target.value)}
            />
          ) : null}
        </fieldset>
      ) : null}

      <div>
        <Button type="submit" loading={saving}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/** Both amounts read and both 0: a trip with no cost isn't finished (AC-2.6). */
function zeroTotal(must: number | null, notMust: number | null): boolean {
  return must === 0 && notMust === 0;
}
