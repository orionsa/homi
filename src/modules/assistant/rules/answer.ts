import { formatDay, formatMoney, formatWeekday } from "@/lib/format";
import type { Language } from "@/modules/identity";

import type { BotButton, BotMessage } from "../client/telegram";
import type { Draft, Missing, Note, WaitingThing } from "../schemas";
import type { HouseNames } from "./house-names";
import { optionsOf, titleOf } from "./reply";
import { wordsIn, type Words } from "./words";

/**
 * What the bot writes (spec 016, AC-2.1, AC-3.1 to AC-3.6, AC-4.1). Pure. What
 * was added comes from the saved records, never from the AI's words, so the bot
 * can't list something that isn't there (AC-2.7).
 */
export type AddedItem = { name: string; quantity: string | null };
export type AddedThing =
  | {
      kind: "task";
      id: string;
      title: string;
      day: string | null;
      time: string | null;
      assignee: { name: string; isWriter: boolean; isWaiting: boolean } | null;
      forWhom: string[];
    }
  | {
      kind: "expense";
      id: string;
      amount: number;
      category: string;
      isMust: boolean;
      payer: { name: string; isWriter: boolean };
      paidOn: string;
      store: string | null;
      description: string | null;
    }
  | {
      kind: "items";
      listId: string;
      list: string;
      added: AddedItem[];
      updated: AddedItem[];
      unchanged: AddedItem[];
    };

/** The list of what a message added, with Undo and a link to each (AC-2.10). */
export function addedMessage(
  things: AddedThing[],
  notes: Note[],
  { language, appUrl, messageId }: { language: Language; appUrl: string; messageId: string },
): BotMessage {
  const t = wordsIn(language);
  const lines = things.flatMap((thing) => linesOf(thing, t, language));
  const changed = things.some(
    (thing) => thing.kind !== "items" || thing.added.length + thing.updated.length > 0,
  );
  const text = [
    ...(lines.length > 0 ? [[t("assistant.bot.added"), ...lines].join("\n")] : []),
    ...notes.map((note) => noteText(note, t)),
  ].join("\n\n");
  return {
    text,
    buttons: [
      ...(changed ? [[{ text: t("assistant.bot.undo"), press: `u:${messageId}` }]] : []),
      ...linksTo(things, t, appUrl),
    ],
  };
}

/** After Undo: what stayed, if anything did, with links to it (AC-4.1, AC-4.2). */
export function undoneMessage(
  stayed: AddedThing[],
  deletedSince: boolean,
  { language, appUrl }: { language: Language; appUrl: string },
): BotMessage {
  const t = wordsIn(language);
  const lines = [
    ...stayed.flatMap((thing) => linesOf(thing, t, language)),
    ...(deletedSince ? [`• ${t("assistant.bot.removedSince")}`] : []),
  ];
  return {
    text: [
      t("assistant.bot.undone"),
      ...(lines.length > 0 ? [[t("assistant.bot.stayed"), ...lines].join("\n")] : []),
    ].join("\n\n"),
    buttons: linksTo(stayed, t, appUrl),
  };
}

function linesOf(thing: AddedThing, t: Words, language: Language): string[] {
  const when = (day: string) => ({ weekday: formatWeekday(day, language), day: formatDay(day) });
  switch (thing.kind) {
    case "task": {
      const { title, day, time, assignee, forWhom } = thing;
      const details = [
        day && time
          ? t("assistant.bot.task.at", { ...when(day), time })
          : day
            ? t("assistant.bot.task.due", when(day))
            : t("assistant.bot.task.noDate"),
        ...(forWhom.length > 0
          ? [t("assistant.bot.task.forWhom", { names: forWhom.join(", ") })]
          : []),
        assignee === null
          ? t("assistant.bot.task.open")
          : assignee.isWriter
            ? t("assistant.bot.task.mine")
            : t(assignee.isWaiting ? "assistant.bot.task.waiting" : "assistant.bot.task.assigned", {
                name: assignee.name,
              }),
      ];
      const name = time ? "assistant.bot.task.appointment" : "assistant.bot.task.todo";
      return [`• ${t(name, { title })} (${details.join(" · ")})`];
    }
    case "expense": {
      const details = [
        thing.category,
        t(thing.isMust ? "assistant.bot.expense.must" : "assistant.bot.expense.notMust"),
        thing.payer.isWriter
          ? t("assistant.bot.expense.paidByMe")
          : t("assistant.bot.expense.paidBy", { name: thing.payer.name }),
        t("assistant.bot.expense.paidOn", { day: formatDay(thing.paidOn) }),
        ...(thing.store ? [t("assistant.bot.expense.store", { store: thing.store })] : []),
        ...(thing.description ? [thing.description] : []),
      ];
      const title = t("assistant.bot.expense.title", { amount: formatMoney(thing.amount) });
      return [`• ${title} (${details.join(" · ")})`];
    }
    case "items":
      return (["added", "updated", "unchanged"] as const).flatMap((how) => {
        const items = thing[how].map(({ name, quantity }) =>
          quantity === null ? name : `${name} (${quantity})`,
        );
        return items.length === 0
          ? []
          : [`• ${t(`assistant.bot.items.${how}`, { list: thing.list, items: items.join(", ") })}`];
      });
  }
}

const PATHS = {
  task: "/tasks/",
  expense: "/money/expenses/",
  items: "/shopping/lists/",
} as const;

function linksTo(things: AddedThing[], t: Words, appUrl: string): BotButton[][] {
  const links = things.map((thing) => ({
    url: new URL(
      PATHS[thing.kind] + (thing.kind === "items" ? thing.listId : thing.id),
      appUrl,
    ).toString(),
    name:
      thing.kind === "task"
        ? thing.title
        : thing.kind === "items"
          ? thing.list
          : (thing.description ?? formatMoney(thing.amount)),
  }));
  return links.map(({ url, name }) => [
    {
      url,
      text:
        links.length === 1
          ? t("assistant.bot.openThing")
          : t("assistant.bot.openNamed", { name: short(name) }),
    },
  ]);
}

const short = (text: string) => (text.length <= 30 ? text : `${text.slice(0, 29).trimEnd()}…`);

/** One question, with a button for each likely answer (AC-3.1, AC-3.2). */
export function questionMessage(
  { draft, missing }: WaitingThing,
  questionId: string,
  { language, names }: { language: Language; names: HouseNames },
): BotMessage {
  const t = wordsIn(language);
  const asked = missing[0]!;
  const nameOf = (all: { id: string; name: string }[], id: string) =>
    all.find((each) => each.id === id)?.name;
  const label = (id: string | null): string | undefined => {
    switch (asked.asksFor) {
      case "amount":
        return undefined;
      case "confirm_amount":
        return t("assistant.bot.ask.yes", { amount: formatMoney(asked.amount) });
      case "time":
        return t("assistant.bot.ask.noTime");
      case "category":
        return nameOf(names.categories, id!);
      case "list":
        return nameOf(names.lists, id!);
      case "person":
        return id === null
          ? t(asked.part === "forWhom" ? "assistant.bot.ask.everyone" : "assistant.bot.ask.nobody")
          : nameOf(names.members, id);
    }
  };
  const buttons = optionsOf(asked).flatMap(({ id }, index) => {
    const text = label(id);
    // A category or member gone since the question was made has no button.
    return text === undefined ? [] : [{ text, press: `q:${questionId}:${index}` }];
  });
  return { text: questionText(asked, draft, t), buttons: inRows(buttons) };
}

function questionText(asked: Missing, draft: Draft, t: Words): string {
  const what = titleOf(draft);
  switch (asked.asksFor) {
    case "amount": {
      const key = asked.otherCurrency ? "amountOther" : "amount";
      return what ? t(`assistant.bot.ask.${key}`, { what }) : t(`assistant.bot.ask.${key}NoName`);
    }
    case "confirm_amount":
      return t("assistant.bot.ask.confirm_amount", { amount: formatMoney(asked.amount) });
    case "category":
      return what
        ? t("assistant.bot.ask.category", { what })
        : t("assistant.bot.ask.categoryNoName");
    case "time":
      return t("assistant.bot.ask.time", { what: what ?? "" });
    case "list":
      return t("assistant.bot.ask.list", { what: what ?? "" });
    case "person": {
      const question =
        asked.part === "paidBy" && !what
          ? t("assistant.bot.ask.paidByNoName")
          : t(`assistant.bot.ask.${asked.part}`, { what: what ?? "" });
      return asked.name
        ? `${t("assistant.bot.ask.unknownName", { name: asked.name })} ${question}`
        : question;
    }
  }
}

const inRows = (buttons: BotButton[]): BotButton[][] =>
  Array.from({ length: Math.ceil(buttons.length / 2) }, (_, row) =>
    buttons.slice(row * 2, row * 2 + 2),
  );

/** Something to say without anything added: a link to Homi goes with it (AC-3.6, AC-6.1). */
export function notesMessage(notes: Note[], language: Language, appUrl: string): BotMessage {
  const t = wordsIn(language);
  return withHomi(notes.map((note) => noteText(note, t)).join("\n\n"), t, appUrl);
}

export function helloMessage(
  { name, house }: { name: string; house: string },
  language: Language,
  appUrl: string,
): BotMessage {
  const t = wordsIn(language);
  return withHomi(t("assistant.bot.hello", { name, house }), t, appUrl);
}

/** To someone who can't use it now, and why (AC-1.5, AC-1.7, AC-5.2, AC-5.5). */
export function closedMessage(
  why: "unknown" | "off" | "unavailable" | "expired" | "taken",
  language: Language,
  appUrl: string,
): BotMessage {
  const t = wordsIn(language);
  return withHomi(t(`assistant.bot.${why}`), t, appUrl);
}

const withHomi = (text: string, t: Words, appUrl: string): BotMessage => ({
  text,
  buttons: [[{ text: t("assistant.bot.openHomi"), url: appUrl }]],
});

function noteText({ code, what }: Note, t: Words): string {
  if (what && (code === "dropped" || code === "not_understood")) {
    return t(`assistant.bot.notes.${code}_what`, { what });
  }
  return t(`assistant.bot.notes.${code}`);
}

/** Telegram takes 4,096 characters a message. */
const MAX_LENGTH = 4000;

/** A long answer in parts, cut at a line or a comma where there is one. */
export function parts(text: string, max = MAX_LENGTH): string[] {
  const found: string[] = [];
  let left = text;
  while (left.length > max) {
    const line = left.lastIndexOf("\n", max);
    const comma = left.lastIndexOf(", ", max - 2) + 2;
    const at = line > max / 2 ? line : comma > max / 2 ? comma : max;
    found.push(left.slice(0, at).trimEnd());
    left = left.slice(at).trimStart();
  }
  return [...found, left];
}
