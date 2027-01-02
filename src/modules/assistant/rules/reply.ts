import type { Reading } from "../reading/schema";
import type { Draft, Missing, WaitingThing } from "../schemas";
import { typedAmount } from "./amount";
import { adultsOf, sameText, type HouseNames } from "./house-names";
import { planOf, type PlanContext } from "./plan";
import { typedTime } from "./time";

/**
 * An answer to the open question (spec 016, AC-3.4; research R9): a button, or
 * text that is the missing part by itself ("350", "16:30", a name), or what the
 * AI read in it. Pure. Each returns the thing with that part filled in, or null
 * when it isn't an answer.
 */
export type Answered = { draft: Draft; missing: Missing[] };

/** The buttons under a question, in order. `id` null is "nobody" or "no time". */
export type Option = { id: string | null };

export function optionsOf(missing: Missing): Option[] {
  switch (missing.asksFor) {
    case "amount":
      return [];
    case "confirm_amount":
    case "time":
      return [{ id: null }];
    case "person":
      // Someone has to have paid; a task can be nobody's.
      return [
        ...missing.options.map((id) => ({ id })),
        ...(missing.part === "paidBy" ? [] : [{ id: null }]),
      ];
    case "category":
    case "list":
      return missing.options.map((id) => ({ id }));
  }
}

export function byButton(thing: WaitingThing, index: number): Answered | null {
  const asked = thing.missing[0]!;
  const option = optionsOf(asked)[index];
  if (!option) return null;
  switch (asked.asksFor) {
    case "amount":
      return null;
    case "confirm_amount":
      return fill(thing, { amount: asked.amount });
    case "time":
      return fill(thing, { time: null });
    case "category":
      return fill(thing, { categoryId: option.id });
    case "list":
      return fill(thing, { listId: option.id });
    case "person":
      return fillPerson(thing, asked.part, option.id);
  }
}

export function byText(thing: WaitingThing, text: string, names: HouseNames): Answered | null {
  const asked = thing.missing[0]!;
  const typed = sameText(text);
  /** The one with this name, if it's exactly one. */
  const named = (
    all: { id: string; name: string }[],
    answered: (id: string) => Answered,
  ): Answered | null => {
    const found = all.filter(({ name }) => sameText(name) === typed);
    return found.length === 1 ? answered(found[0]!.id) : null;
  };
  switch (asked.asksFor) {
    case "amount": {
      const amount = typedAmount(text);
      return amount === null ? null : fill(thing, { amount });
    }
    case "confirm_amount": {
      const amount = YES.has(typed) ? asked.amount : typedAmount(text);
      return amount === null ? null : fill(thing, { amount });
    }
    case "time": {
      if (NO_TIME.has(typed)) return fill(thing, { time: null });
      const time = typedTime(text);
      return time === null ? null : fill(thing, { time });
    }
    case "category":
      return named(names.categories, (id) => fill(thing, { categoryId: id }));
    case "list":
      return named(names.lists, (id) => fill(thing, { listId: id }));
    case "person": {
      if (asked.part !== "paidBy" && NOBODY.has(typed)) return fillPerson(thing, asked.part, null);
      if (ME.has(typed)) return fillPerson(thing, asked.part, names.writerId);
      return named(asked.part === "forWhom" ? names.members : adultsOf(names), (id) =>
        fillPerson(thing, asked.part, id),
      );
    }
  }
}

const YES = new Set(["yes", "ok", "y", "כן", "נכון", "אוקיי", "אישור"]);
const NO_TIME = new Set(["no time", "בלי שעה", "ללא שעה", "אין שעה"]);
const NOBODY = new Set(["nobody", "no one", "אף אחד", "אף אחת"]);
const ME = new Set(["me", "i", "אני", "לי"]);

/**
 * The part that was asked about, out of what the AI read in the answer. Only
 * that part: nothing else about the thing can change here.
 */
export function byReading(
  thing: WaitingThing,
  reading: Reading,
  context: PlanContext,
): Answered | null {
  const asked = thing.missing[0]!;
  const { ready, waiting } = planOf(reading, context);
  const read = [...ready, ...waiting.map(({ draft }) => draft)].find(
    ({ kind }) => kind === thing.draft.kind,
  );
  if (!read) return null;
  switch (read.kind) {
    case "expense":
      if (asked.asksFor === "amount" || asked.asksFor === "confirm_amount") {
        if (read.amount !== null) return fill(thing, { amount: read.amount });
        // An amount in words is checked with a button, as always.
        const check = waiting
          .flatMap(({ missing }) => missing)
          .find((each) => each.asksFor === "confirm_amount");
        return check ? { ...thing, missing: [check, ...thing.missing.slice(1)] } : null;
      }
      if (asked.asksFor === "category" && read.categoryId) {
        return fill(thing, { categoryId: read.categoryId });
      }
      if (asked.asksFor === "person" && asked.part === "paidBy") {
        const said = reading.things.some(
          (each) => each.kind === "expense" && ["me", "members"].includes(each.paidBy.kind),
        );
        const unsure = waiting.some(({ missing }) => missing.some((m) => m.asksFor === "person"));
        return said && !unsure ? fillPerson(thing, "paidBy", read.paidBy) : null;
      }
      return null;
    case "task":
      if (asked.asksFor === "time" && read.time) return fill(thing, { time: read.time });
      if (asked.asksFor === "person") {
        const id = asked.part === "assignee" ? read.assigneeId : read.forWhom[0];
        return id ? fillPerson(thing, asked.part, id) : null;
      }
      return null;
    case "items":
      return asked.asksFor === "list" && read.listId ? fill(thing, { listId: read.listId }) : null;
  }
}

/** What an expired question's answer looks like, so the bot can say it came too late (AC-3.5). */
export function looksLikeAnswer(asksFor: string, text: string): boolean {
  if (asksFor === "amount" || asksFor === "confirm_amount") return typedAmount(text) !== null;
  return asksFor === "time" && typedTime(text) !== null;
}

/** The names a thing goes by when the bot says it wasn't added (AC-3.4). */
export function titleOf(draft: Draft): string | undefined {
  if (draft.kind === "task") return draft.title;
  if (draft.kind === "items") return draft.lines.join(", ").slice(0, 200);
  return draft.description ?? undefined;
}

function fill(thing: WaitingThing, values: Record<string, unknown>): Answered {
  return { draft: { ...thing.draft, ...values } as Draft, missing: thing.missing.slice(1) };
}

function fillPerson(
  thing: WaitingThing,
  part: "assignee" | "forWhom" | "paidBy",
  id: string | null,
): Answered {
  if (part === "assignee") return fill(thing, { assigneeId: id });
  if (part === "paidBy") return fill(thing, { paidBy: id });
  return fill(thing, { forWhom: id === null ? [] : [id] });
}
