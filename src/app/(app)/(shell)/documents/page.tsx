import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { getDesign } from "@/lib/look";
import {
  documentFiltersSchema,
  listDocuments,
  type DocumentFilters as Filters,
  type DocumentSummary,
} from "@/modules/documents";
import { Button, EmptyState, FileText, Plus, Text, Trash2, type SelectOption } from "@/ui";

import { DocumentsSummary } from "../summary/DocumentsSummary";
import { documentWords } from "./document-shown";
import { documentsPage } from "./documents-server";
import { DocumentFilters, type DocumentFilterValues } from "./DocumentFilters";
import { DocumentsList } from "./DocumentsList";
import { DocumentsScreen } from "./DocumentsScreen";

type Params = Record<"member" | "car" | "type", string | string[] | undefined>;

/** The filters in the address, as the module takes them; anything that isn't one is left out. */
function filtersFrom(params: Params): { values: DocumentFilterValues; filters: Filters } {
  const one = (value: string | string[] | undefined) =>
    typeof value === "string" && value !== "" ? value : undefined;
  const values = { member: one(params.member), car: one(params.car), type: one(params.type) };
  const parsed = documentFiltersSchema.safeParse({
    memberId: values.member,
    carLabel: values.car,
    type: values.type,
  });
  return parsed.success ? { values, filters: parsed.data } : { values: {}, filters: {} };
}

/**
 * Documents (spec 010, AC-3.1–AC-3.4; contracts/routes.md `/documents`):
 * the house's documents in three groups, "Renew soon", "Later" and
 * "Expired", each row with its owner, expiry date, how far it is and its
 * renewal state in words; filters by member, car and type that combine and
 * clear (AC-3.3). In the new look, the soonest renewal is on a card under the
 * filters (spec 012, AC-3.1). With none, one line on what Documents is for, and "Add".
 */
/** "Deleted documents", at the bottom of the list (AC-6.2). */
async function DeletedLink() {
  const t = await getTranslations("documents");
  return (
    <div>
      <Button href="/documents/deleted" variant="ghost" size="sm" icon={Trash2}>
        {t("deletedLink")}
      </Button>
    </div>
  );
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { user } = await documentsPage();
  const t = await getTranslations("documents");
  const { values, filters } = filtersFrom(await searchParams);
  const filtered = Object.values(filters).some(Boolean);
  const { all, shown } = await withUserTransaction(user, async (tx) => {
    const everything = await listDocuments(tx);
    return { all: everything, shown: filtered ? await listDocuments(tx, filters) : everything };
  });

  const inNewLook = (await getDesign()).kind === "look";

  if (all.length === 0) {
    return (
      <DocumentsScreen title={t("title")}>
        <EmptyState
          icon={FileText}
          title={t("empty")}
          action={
            <Button href="/documents/new" icon={Plus}>
              {t("add")}
            </Button>
          }
        />
        <DeletedLink />
      </DocumentsScreen>
    );
  }

  return (
    <DocumentsScreen title={t("title")}>
      <div>
        <Button href="/documents/new" icon={Plus}>
          {t("add")}
        </Button>
      </div>
      <DocumentFilters values={values} options={await filterOptions(all)} />
      {inNewLook ? <DocumentsSummary documents={shown} /> : null}
      {shown.length === 0 ? (
        <Text tone="muted">{t("filters.none")}</Text>
      ) : (
        <DocumentsList documents={shown} />
      )}
      <DeletedLink />
    </DocumentsScreen>
  );
}

/** What each filter offers: the members, cars and types the house's documents have (AC-3.3). */
async function filterOptions(
  documents: readonly DocumentSummary[],
): Promise<Record<"member" | "car" | "type", SelectOption[]>> {
  const t = await getTranslations("documents");
  const words = await documentWords();
  const members = new Map<string, string>();
  const cars = new Set<string>();
  const types = new Set<DocumentSummary["type"]>();
  for (const document of documents) {
    types.add(document.type);
    if (document.owner?.kind === "car") cars.add(document.owner.label);
    if (document.owner?.kind === "member") {
      const owner = words.owner(document.owner);
      members.set(document.owner.id, owner?.label ?? document.owner.name);
    }
  }
  const byLabel = (a: SelectOption, b: SelectOption) => a.label.localeCompare(b.label);
  return {
    member: [...members].map(([value, label]) => ({ value, label })).sort(byLabel),
    car: [...cars].map((name) => ({ value: name, label: name })).sort(byLabel),
    type: [...types].map((type) => ({ value: type, label: t(`types.${type}`) })).sort(byLabel),
  };
}
