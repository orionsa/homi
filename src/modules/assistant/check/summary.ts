import he from "../../../../messages/he.json";
import { labelOf, type HouseNames } from "../rules/house-names";
import type { Plan } from "../rules/plan";
import type { Draft } from "../schemas";

import type { FindLabel } from "../../../../tests/assistant/labels";
import { HOUSE } from "../../../../tests/assistant/messages";

/** The made-up house of messages.ts. A name or a category's key stands for its id. */
export const NAMES: HouseNames = {
  writerId: HOUSE.writer,
  members: HOUSE.members.map(({ name, role }) => ({ id: name, name, role })),
  lists: HOUSE.lists.map((name) => ({ id: name, name, recurring: true })),
  categories: Object.entries(he.financeCategories).map(([key, name]) => ({ id: key, name })),
  stores: HOUSE.stores.map((name) => ({ id: name, name })),
  released: { tasks: true, shopping: true, money: true },
};

const KINDS = { m: "members", l: "lists", c: "categories", s: "stores" } as const;

export const findLabel: FindLabel = (letter, name) => {
  const kind = KINDS[letter];
  const index = NAMES[kind].findIndex(({ id }) => id === name);
  return index < 0 ? undefined : labelOf(kind, index);
};

/** What Homi would do, one short line each: added, then asked, then said. */
export function summaryOf({ ready, waiting, notes }: Plan): string[] {
  return [
    ...ready.map(draftLine),
    ...waiting.map(({ draft, missing }) => `? ${missing[0]!.asksFor} ${draftLine(draft)}`),
    ...notes.map(({ code }) => `note ${code}`),
  ];
}

/** 240 or 312.50. */
const amountText = (agorot: number) =>
  agorot % 100 === 0 ? String(agorot / 100) : (agorot / 100).toFixed(2);

function draftLine(draft: Draft): string {
  switch (draft.kind) {
    case "task": {
      const { day, time, assigneeId, forWhom, title } = draft;
      return `task ${day ?? "-"} ${time ?? "-"} by ${assigneeId ?? "-"} for ${forWhom.join(", ") || "-"}: ${title}`;
    }
    case "items":
      return `items ${draft.listId ?? "-"}: ${draft.lines.join(", ")}`;
    case "expense":
      return `expense ${draft.amount === null ? "-" : amountText(draft.amount)} ${draft.categoryId ?? "-"} ${
        draft.isMust ? "must" : "nice"
      } by ${draft.paidBy} on ${draft.paidOn} at ${draft.storeId ?? "-"}: ${draft.description ?? ""}`;
  }
}
