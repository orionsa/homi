"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { formatMoney } from "@/lib/format";
import { parseShekels } from "@/lib/money";
import { AmountInput, BottomSheet, Button, Card, Chip, Text, toast, Trash2 } from "@/ui";

import { useUndoToast } from "../../UndoDelete";
import type { MoneyFormError } from "../../expenses/actions";
import { removeBudgetAction, setBudgetAction } from "./actions";

/** A category on the Budgets screen: its name in the person's language, and this month's budget. */
export type BudgetItem = {
  categoryId: string;
  name: string;
  emoji: string;
  /** In agorot; null for "No budget". */
  amount: number | null;
};

/**
 * The Budgets list (spec 009, AC-1.1–1.5): one row per category with its
 * budget or "No budget", and hidden categories with a budget apart. Tapping
 * a row opens a sheet with the amount, Save, and "Remove budget" when it has
 * one. Removing offers "Undo", which sets the old amount back.
 */
export function BudgetsList({ shown, hidden }: { shown: BudgetItem[]; hidden: BudgetItem[] }) {
  const t = useTranslations("money.budgets");
  const [editing, setEditing] = useState<BudgetItem | null>(null);
  const [open, setOpen] = useState(false);

  function edit(item: BudgetItem) {
    setEditing(item);
    setOpen(true);
  }

  return (
    <>
      <Card as="section">
        <ul className="flex flex-col" aria-label={t("listLabel")}>
          {shown.map((item) => (
            <BudgetRow key={item.categoryId} item={item} onEdit={edit} />
          ))}
        </ul>
      </Card>
      {hidden.length > 0 ? (
        <Card as="section" labelledBy="hidden-budgets">
          <div className="flex flex-col gap-2">
            <Text variant="subtitle" as="h2" id="hidden-budgets">
              {t("hiddenTitle")}
            </Text>
            <ul className="flex flex-col">
              {hidden.map((item) => (
                <BudgetRow key={item.categoryId} item={item} onEdit={edit} hidden />
              ))}
            </ul>
          </div>
        </Card>
      ) : null}
      {editing ? (
        <BudgetSheet
          // A new sheet for each category, so the field starts from its amount.
          key={editing.categoryId}
          item={editing}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  );
}

function BudgetRow({
  item,
  onEdit,
  hidden = false,
}: {
  item: BudgetItem;
  onEdit: (item: BudgetItem) => void;
  hidden?: boolean;
}) {
  const t = useTranslations("money.budgets");
  const amount = item.amount === null ? t("noBudget") : formatMoney(item.amount);
  return (
    <li>
      <button
        type="button"
        onClick={() => onEdit(item)}
        aria-label={t("edit", { name: item.name, amount })}
        className="flex min-h-11 w-full items-center gap-3 rounded-md px-1 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span aria-hidden="true" className="w-8 shrink-0 text-center text-title">
          {item.emoji}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-body text-foreground">{item.name}</span>
          {hidden ? <Chip tone="neutral">{t("hidden")}</Chip> : null}
        </span>
        <span
          dir={item.amount === null ? undefined : "ltr"}
          className={
            item.amount === null
              ? "shrink-0 text-caption text-muted-foreground"
              : "shrink-0 text-body font-bold text-foreground tabular-nums"
          }
        >
          {amount}
        </span>
      </button>
    </li>
  );
}

function BudgetSheet({
  item,
  open,
  onOpenChange,
}: {
  item: BudgetItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("money.budgets");
  const amountErrors = useTranslations("amountErrors");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const showUndo = useUndoToast();
  const [amountError, setAmountError] = useState<string | undefined>();
  const [error, setError] = useState<MoneyFormError | null>(null);
  const [saving, startSaving] = useTransition();
  const [removing, startRemoving] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get("amount") ?? "");
    const parsed = parseShekels(typed);
    if (!parsed.ok) {
      setAmountError(amountErrors(parsed.error));
      return;
    }
    startSaving(async () => {
      const result = await setBudgetAction(item.categoryId, typed);
      if (result) {
        setError(result.error);
        return;
      }
      openChange(false);
      toast({ message: t("saved"), tone: "success" });
      router.refresh();
    });
  }

  function remove() {
    startRemoving(async () => {
      const result = await removeBudgetAction(item.categoryId);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      openChange(false);
      showUndo(
        t("removed"),
        () => setBudgetAction(item.categoryId, result.previousAmount),
        t("restored"),
      );
      router.refresh();
    });
  }

  // Closing the sheet forgets any message, so reopening starts clean.
  function openChange(next: boolean) {
    if (!next) {
      setAmountError(undefined);
      setError(null);
    }
    onOpenChange(next);
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={openChange}
      title={t("sheetTitle", { name: item.name })}
      closeLabel={t("close")}
    >
      <form onSubmit={save} className="flex flex-col gap-4 pb-2" noValidate>
        <AmountInput
          label={t("amount")}
          hint={t("amountHint")}
          name="amount"
          defaultValue={item.amount ?? undefined}
          errorMessage={(reason) => amountErrors(reason)}
          error={amountError}
          onValueChange={() => {
            setAmountError(undefined);
            setError(null);
          }}
          required
          autoFocus
        />
        {error ? (
          <div role="alert">
            <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
          </div>
        ) : null}
        <Button type="submit" loading={saving} fullWidth>
          {t("save")}
        </Button>
        {item.amount !== null ? (
          <Button variant="danger" icon={Trash2} loading={removing} onClick={remove} fullWidth>
            {t("remove")}
          </Button>
        ) : null}
      </form>
    </BottomSheet>
  );
}
