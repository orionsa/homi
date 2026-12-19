"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { isolate } from "@/lib/format";
import {
  Button,
  Combobox,
  Dialog,
  Input,
  SegmentedControl,
  Select,
  Text,
  TextArea,
  toast,
  type ComboboxChoice,
} from "@/ui";

import { saveDocumentAction, type DocumentFormState } from "./actions";
import { FileField, kindOf, type ShownFile } from "./FileField";

/** The types, in the form's order (AC-1.2; `DOCUMENT_TYPES`). */
const TYPES = [
  "insurance",
  "warranty",
  "car_test",
  "licence",
  "passport",
  "id_card",
  "other",
] as const;

/** ID documents keep no file (AC-2.1; `ID_DOCUMENT_TYPES`). */
const ID_TYPES: readonly string[] = ["licence", "passport", "id_card"];

export type OwnerKind = "member" | "car" | "house";

export type DocumentFormValues = {
  type: string;
  name: string;
  owner: OwnerKind;
  memberId: string;
  carLabel: string;
  expiresOn: string;
  leadDays: string;
  notes: string;
  /** The linked bill's id, or "". */
  recurringExpenseId: string;
};

/** A member the document can be for, kids included (AC-1.3). */
export type FormMember = { id: string; label: string };

/** A bill the document can be linked to: one of the house's live bills (AC-1.7). */
export type FormBill = { id: string; name: string };

type Missing = "name" | "expiresOn" | "member" | "car" | "leadDays";

/**
 * A document's form (spec 010, AC-1.1–AC-1.4, AC-1.6, AC-1.8;
 * contracts/routes.md `/documents/new`): its type, its name, whose it is (a
 * member of the house, kids included, or a car, with the car names already
 * used offered, or the house), its expiry date, how many days before it the
 * renewal starts (30 unless changed), and notes. Errors keep what was typed
 * (the form sends itself, as `sendKeepingValues` does); the server checks
 * everything again.
 *
 * Its file (AC-1.5, AC-6.4): one PDF or photo, sent with the form, or the
 * current one removed. An ID document has no file field, says why, and hints
 * not to write its number in the notes (AC-2.1, AC-2.4); changing a
 * document with a file to an ID type asks first (AC-2.3).
 */
export function DocumentForm({
  documentId,
  seenUpdatedAt,
  values,
  members,
  cars,
  bills,
  back,
  file = null,
}: {
  /** The document being changed; none when adding one. */
  documentId?: string;
  /** When the document was last saved, as the form loaded it (ISO): a later save refuses `changed`. */
  seenUpdatedAt?: string;
  values: DocumentFormValues;
  members: readonly FormMember[];
  /** The car names already used on the house's documents (AC-1.4). */
  cars: readonly string[];
  /**
   * The house's live bills to link (AC-1.7), or null while `finance` isn't
   * released: then there's no choice, and a saved link is kept as it is.
   */
  bills: readonly FormBill[] | null;
  /** Where Back goes (a same-site path). */
  back: string;
  /** The document's saved file, when it has one. */
  file?: ShownFile | null;
}) {
  const t = useTranslations("documents.form");
  const types = useTranslations("documents.types");
  const errors = useTranslations("documents.errors");
  const files = useTranslations("documents.file");
  const router = useRouter();
  const [state, action, pending] = useActionState<DocumentFormState, FormData>(
    saveDocumentAction,
    null,
  );
  const [owner, setOwner] = useState<OwnerKind>(values.owner);
  const [car, setCar] = useState<ComboboxChoice[]>(
    values.carLabel
      ? [
          cars.includes(values.carLabel)
            ? { id: values.carLabel, name: values.carLabel }
            : { id: null, name: values.carLabel },
        ]
      : [],
  );
  const [missing, setMissing] = useState<Missing | null>(null);
  const [type, setType] = useState(values.type);
  const [chosen, setChosen] = useState<File | null>(null);
  const [removed, setRemoved] = useState(false);
  // The form as it will be sent, while "The file will be removed" is asked.
  const [confirming, setConfirming] = useState<FormData | null>(null);
  const isId = ID_TYPES.includes(type);
  const shownFile: ShownFile | null = chosen
    ? { name: chosen.name, size: chosen.size, kind: kindOf(chosen) }
    : removed
      ? null
      : file;

  // Each saved result is handled once (the effect runs again when the page refreshes).
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      if (state.fileError) toast({ message: t("fileNotSaved"), tone: "danger" });
      else toast({ message: t(state.done), tone: "success" });
      router.push(state.to);
    }
  }, [state, router, t]);

  function checkBeforeSending(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const filled = (name: string) => String(data.get(name) ?? "").trim() !== "";
    const lead = Number(data.get("leadDays"));
    let found: Missing | null = null;
    if (!filled("name")) found = "name";
    else if (!filled("expiresOn")) found = "expiresOn";
    else if (owner === "member" && !filled("memberId")) found = "member";
    else if (owner === "car" && car.length === 0) found = "car";
    else if (!Number.isInteger(lead) || lead < 1 || lead > 180) found = "leadDays";
    setMissing(found);
    // The form sends itself, so the fields keep what was typed (as `sendKeepingValues`).
    event.preventDefault();
    if (found) return;
    if (chosen && !isId) data.set("file", chosen);
    else if (removed) data.set("removeFile", "1");
    if (isId && (chosen || (file && !removed))) {
      setConfirming(data);
      return;
    }
    startTransition(() => action(data));
  }

  const error = state && "error" in state ? state.error : null;
  return (
    <form action={action} onSubmit={checkBeforeSending} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="back" value={back} />
      {documentId ? <input type="hidden" name="documentId" value={documentId} /> : null}
      {seenUpdatedAt ? <input type="hidden" name="seenUpdatedAt" value={seenUpdatedAt} /> : null}
      <Select
        label={t("type")}
        name="type"
        defaultValue={values.type}
        onChange={(event) => setType(event.target.value)}
        options={TYPES.map((value) => ({ value, label: types(value) }))}
      />
      <Input
        label={t("name")}
        name="name"
        defaultValue={values.name}
        maxLength={80}
        required
        autoFocus={!documentId}
        error={missing === "name" ? t("nameMissing") : undefined}
      />
      <SegmentedControl
        legend={t("whose")}
        name="owner"
        options={[
          { value: "member", label: t("owner.member") },
          { value: "car", label: t("owner.car") },
          { value: "house", label: t("owner.house") },
        ]}
        value={owner}
        onChange={(chosen) => {
          setOwner(chosen);
          setMissing(null);
        }}
      />
      {/* Only hidden when another owner is chosen, never removed, so nothing chosen is lost. */}
      <div hidden={owner !== "member"}>
        <Select
          label={t("member")}
          name="memberId"
          defaultValue={values.memberId}
          options={[
            { value: "", label: t("chooseMember") },
            ...members.map((member) => ({ value: member.id, label: member.label })),
          ]}
          error={missing === "member" ? t("memberMissing") : undefined}
        />
      </div>
      <div hidden={owner !== "car"}>
        <Combobox
          label={t("car")}
          hint={t("carHint")}
          options={cars.map((name) => ({ id: name, name }))}
          value={car}
          onChange={setCar}
          maxLength={40}
          createLabel={(name) => t("useCar", { name: isolate(name) })}
          removeLabel={(name) => t("removeCar", { name })}
          error={missing === "car" ? t("carMissing") : undefined}
        />
        <input type="hidden" name="carLabel" value={car[0]?.name ?? ""} />
      </div>
      <Input
        label={t("expiresOn")}
        type="date"
        name="expiresOn"
        defaultValue={values.expiresOn}
        required
        error={missing === "expiresOn" ? t("expiresOnMissing") : undefined}
      />
      <Input
        label={t("leadDays")}
        hint={t("leadDaysHint")}
        type="number"
        inputMode="numeric"
        name="leadDays"
        dir="ltr"
        defaultValue={values.leadDays}
        error={missing === "leadDays" ? t("leadDaysWrong") : undefined}
      />
      <TextArea
        label={t("notes")}
        hint={isId ? t("notesIdHint") : undefined}
        name="notes"
        defaultValue={values.notes}
        maxLength={1000}
      />
      {isId ? (
        <Text variant="caption" tone="muted">
          {files("idOnly")}
        </Text>
      ) : (
        <FileField
          heading="label"
          file={shownFile}
          onFile={(next) => {
            setChosen(next);
            setRemoved(false);
          }}
          onRemove={() => {
            setChosen(null);
            setRemoved(file !== null);
          }}
          busy={pending}
        />
      )}
      {bills ? (
        <Select
          label={t("bill")}
          hint={t("billHint")}
          name="recurringExpenseId"
          defaultValue={values.recurringExpenseId}
          options={[
            { value: "", label: t("noBill") },
            ...bills.map((bill) => ({ value: bill.id, label: bill.name })),
            // A linked bill that has ended stays linked (AC-6.5) unless another is chosen.
            ...(values.recurringExpenseId &&
            !bills.some((bill) => bill.id === values.recurringExpenseId)
              ? [{ value: values.recurringExpenseId, label: t("billEnded") }]
              : []),
          ]}
        />
      ) : (
        <input type="hidden" name="recurringExpenseId" value={values.recurringExpenseId} />
      )}

      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error)}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("save")}
      </Button>
      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={t("typeChange.title")}
        description={t("typeChange.description")}
        confirmLabel={t("typeChange.confirm")}
        cancelLabel={t("typeChange.cancel")}
        tone="danger"
        onConfirm={() => {
          const data = confirming;
          setConfirming(null);
          if (data) startTransition(() => action(data));
        }}
      />
    </form>
  );
}
