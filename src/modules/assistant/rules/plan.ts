import type { Day } from "@/lib/months";
import { todayIn } from "@/lib/months";
import { itemLines, readLine } from "@/lib/item-lines";
import { localDayAndTime, type Time } from "@/lib/zoned-time";

import type {
  ReadExpense,
  Reading,
  ReadItems,
  ReadJob,
  ReadTime,
  ReadWho,
} from "../reading/schema";
import type { Draft, Missing, Note, NoteCode, WaitingThing } from "../schemas";
import { amountOf } from "./amount";
import { addDays, dayOf } from "./day";
import { adultsOf, byLabel, sameText, type HouseNames } from "./house-names";
import { clockTime } from "./time";

/**
 * From what the AI read to what Homi does (spec 016, research R1): what to add
 * now, what to ask about first, and what to say instead. Pure, and the only
 * place that decides it: labels become this house's ids, days and times are
 * worked out, and amounts are checked against the message.
 */
export type Plan = { ready: Draft[]; waiting: WaitingThing[]; notes: Note[] };

export type PlanContext = {
  names: HouseNames;
  /** The message's own words, to check amounts and hours against. */
  message: string;
  /** When it was sent. */
  now: Date;
  timeZone: string;
};

/** AC-6.4. The item limit is spec 014's. */
export const MAX_THINGS = 10;
export const MAX_ITEMS = 100;
/** What Homi's own forms accept. */
const MAX_TITLE = 100;
const MAX_DESCRIPTION = 200;
const MAX_ITEM_NAME = 60;

type Step = WaitingThing | { draft: Draft; missing: [] } | Note;

export function planOf(reading: Reading, context: PlanContext): Plan {
  const steps = reading.things.map((thing): Step => {
    switch (thing.kind) {
      case "job":
        return context.names.released.tasks ? planJob(thing, context) : { code: "no_tasks" };
      case "items":
        return context.names.released.shopping
          ? planItems(thing, context)
          : { code: "no_shopping" };
      case "expense":
        return context.names.released.money ? planExpense(thing, context) : { code: "no_money" };
      case "not-supported":
        return { code: CANNOT[thing.what] };
    }
  });

  const drafts = steps.filter((step) => "draft" in step);
  const things = drafts.filter(({ draft }) => draft.kind !== "items").length;
  const items = drafts.reduce(
    (sum, { draft }) => sum + (draft.kind === "items" ? draft.lines.length : 0),
    0,
  );
  if (things > MAX_THINGS || items > MAX_ITEMS) {
    return { ready: [], waiting: [], notes: [{ code: "too_many" }] };
  }

  const notes = new Map<NoteCode, Note>();
  for (const step of steps) if ("code" in step && !notes.has(step.code)) notes.set(step.code, step);
  // A reading with nothing in it: a greeting, an empty list.
  if (steps.length === 0) notes.set("cannot", { code: "cannot" });
  return {
    ready: oneListOnce(drafts.filter(({ missing }) => missing.length === 0)),
    waiting: drafts.filter((step): step is WaitingThing => step.missing.length > 0),
    notes: [...notes.values()],
  };
}

const CANNOT = {
  event: "cannot_event",
  question: "cannot_question",
  change: "cannot_change",
  repeat: "cannot_repeat",
  other: "cannot",
} as const satisfies Record<string, NoteCode>;

/** Items for the same list are added together, so a name on two lines is still one item. */
function oneListOnce(steps: { draft: Draft }[]): Draft[] {
  const together: Draft[] = [];
  for (const { draft } of steps) {
    const same = together.find(
      (each) => each.kind === "items" && draft.kind === "items" && each.listId === draft.listId,
    );
    if (same?.kind === "items" && draft.kind === "items") same.lines.push(...draft.lines);
    else together.push(draft.kind === "items" ? { ...draft, lines: [...draft.lines] } : draft);
  }
  return together;
}

const step = (draft: Draft, missing: Missing[]): Step => ({ draft, missing }) as Step;

// ---- A to-do or an appointment (AC-2.2 to AC-2.4) ---------------------------------------------

function planJob(job: ReadJob, { names, message, now, timeZone }: PlanContext): Step {
  const title = clip(job.title, MAX_TITLE);
  if (title === null) return { code: "not_understood" };
  const when = whenOf(job, { message, now, timeZone });
  if (when === null) return { code: "not_understood", what: title };

  const missing: Missing[] = [];
  const assignee = membersOf(job.assignee, names, "assignee");
  const forWhom = membersOf(job.forWhom, names, "forWhom");
  if (assignee.missing) missing.push(assignee.missing);
  if (forWhom.missing) missing.push(forWhom.missing);
  // A visit on a day has a time; without a day it's just something to do.
  if (job.isVisit && when.day !== null && when.time === null) missing.push({ asksFor: "time" });
  return step(
    {
      kind: "task",
      title,
      day: when.day,
      time: when.time,
      assigneeId: assignee.ids[0] ?? null,
      forWhom: forWhom.ids,
    },
    missing,
  );
}

/** Its day and time, or null when one of them can't exist. */
function whenOf(
  { day: readDay, time: readTime }: { day: ReadJob["day"]; time: ReadTime },
  { message, now, timeZone }: Omit<PlanContext, "names">,
): { day: Day | null; time: Time | null } | null {
  if (readTime.kind === "in-minutes") {
    return localDayAndTime(new Date(now.getTime() + readTime.minutes * 60_000), timeZone);
  }
  const time =
    readTime.kind === "at"
      ? clockTime(readTime.hour, readTime.minute, readTime.part, message)
      : null;
  if (readTime.kind === "at" && time === null) return null;
  const day = dayOf(readDay, { now, timeZone, looks: "ahead", time });
  if (day === "invalid") return null;
  if (day !== null || time === null) return { day, time };
  // A time and no day: the next time the clock shows it.
  const today = localDayAndTime(now, timeZone);
  return { day: time > today.time ? today.day : addDays(today.day, 1), time };
}

// ---- Shopping items (AC-2.5) ---------------------------------------------------------------------

function planItems(items: ReadItems, { names }: PlanContext): Step {
  const lines = items.lines.flatMap(itemLines);
  if (lines.length === 0 || lines.some((line) => readLine(line).name.length > MAX_ITEM_NAME)) {
    return { code: "not_understood" };
  }
  if (names.lists.length === 0) return { code: "no_list" };
  const named = items.list.trim() !== "not-said";
  const list = named
    ? byLabel(names, "lists", items.list)
    : names.lists.find(({ recurring }) => recurring);
  return step(
    { kind: "items", listId: list?.id ?? null, lines },
    list ? [] : [{ asksFor: "list", options: names.lists.map(({ id }) => id) }],
  );
}

// ---- An expense (AC-2.6, AC-3.1, AC-3.2) ------------------------------------------------------------

function planExpense(expense: ReadExpense, context: PlanContext): Step {
  const { names, message, now, timeZone } = context;
  const store = byLabel(names, "stores", expense.store);
  const description = clip(expense.description, MAX_DESCRIPTION);
  const paidOn = dayOf(expense.day, { now, timeZone, looks: "back" });
  if (paidOn === "invalid") {
    return { code: "not_understood", ...(description && { what: description }) };
  }

  const missing: Missing[] = [];
  const amount = amountOf(expense, message);
  if (amount.kind === "ask") {
    missing.push({ asksFor: "amount", otherCurrency: amount.otherCurrency });
  } else if (amount.kind === "check") {
    missing.push({ asksFor: "confirm_amount", amount: amount.agorot });
  }

  // A label Homi never sent is no category at all.
  const likely = unique(
    expense.categories.flatMap((label) => byLabel(names, "categories", label)?.id ?? []),
  );
  if (likely.length !== 1) {
    const options = likely.length > 1 ? likely : names.categories.map(({ id }) => id);
    if (options.length === 0) return { code: "not_understood" };
    missing.push({ asksFor: "category", options });
  }

  const payer = membersOf(expense.paidBy, names, "paidBy");
  if (payer.missing) missing.push(payer.missing);
  return step(
    {
      kind: "expense",
      amount: amount.kind === "written" ? amount.agorot : null,
      categoryId: likely.length === 1 ? likely[0]! : null,
      isMust: expense.must !== "no",
      paidBy: payer.ids[0] ?? names.writerId,
      paidOn: paidOn ?? todayIn(timeZone, now),
      storeId: store?.id ?? null,
      description,
    },
    missing,
  );
}

// ---- People --------------------------------------------------------------------------------------------

/**
 * The members a name means, or the question to ask (AC-3.2): a name that fits
 * two of them or nobody, two people where only one can be, or a kid who'd do a
 * task or pay.
 */
function membersOf(
  who: ReadWho,
  names: HouseNames,
  part: Extract<Missing, { asksFor: "person" }>["part"],
): { ids: string[]; missing?: Missing } {
  if (who.kind === "not-said") return { ids: [] };
  if (who.kind === "me") return { ids: [names.writerId] };
  const allowed = part === "forWhom" ? names.members : adultsOf(names);
  const ask = (name: string | null, options: { id: string }[]) => ({
    ids: [],
    missing: { asksFor: "person" as const, part, name, options: options.map(({ id }) => id) },
  });
  if (who.kind === "unknown") return ask(clip(who.name, 60), allowed);

  const meant = unique(
    who.members.flatMap((label) => byLabel(names, "members", label)?.id ?? []),
  ).map((id) => names.members.find((member) => member.id === id)!);
  if (meant.length === 0) return ask(null, allowed);
  // Two members with one name: the AI can only have guessed which.
  const couldBe = allowed.filter((member) =>
    meant.some((each) => sameText(each.name) === sameText(member.name)),
  );
  if (couldBe.length === 0) return ask(null, allowed);
  if (part === "forWhom" && couldBe.length === meant.length) {
    return { ids: couldBe.map(({ id }) => id) };
  }
  return couldBe.length === 1 ? { ids: [couldBe[0]!.id] } : ask(null, couldBe);
}

const unique = (ids: string[]) => [...new Set(ids)];

/** One tidy line of at most this many characters, or null when nothing is left. */
function clip(text: string, max: number): string | null {
  const line = text.replace(/[\s\u0085\u001c-\u001f]+/g, " ").trim();
  if (line === "") return null;
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}
