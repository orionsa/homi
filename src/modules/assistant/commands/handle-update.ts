import { sql } from "kysely";

import type { Database } from "@/lib/db/client";
import {
  withUserTransaction,
  withVisitorTransaction,
  type SignedInUser,
  type Transaction,
} from "@/lib/db/transaction";
import { log } from "@/lib/log";
import { todayIn } from "@/lib/months";
import { readReleaseSwitches, type ReleaseSwitches } from "@/lib/release-switches";
import { zonedMoment } from "@/lib/zoned-time";
import type { CurrentMember, Language } from "@/modules/identity";

import { AiError, type Ai } from "../client/ai";
import type { BotMessage, Telegram } from "../client/telegram";
import { requireAdult } from "../current";
import { AssistantError } from "../errors";
import { readResults, readThings } from "../queries/added-things";
import { readHouseNames } from "../queries/house-names";
import { getAssistantSettings } from "../queries/settings";
import { INSTRUCTIONS, messageText } from "../reading/prompt";
import type { Reading } from "../reading/schema";
import {
  addedMessage,
  closedMessage,
  helloMessage,
  notesMessage,
  parts,
  questionMessage,
  undoneMessage,
} from "../rules/answer";
import type { HouseNames } from "../rules/house-names";
import { planOf } from "../rules/plan";
import { byButton, byReading, byText, looksLikeAnswer, type Answered } from "../rules/reply";
import { wordsIn } from "../rules/words";
import type { Note, WaitingThing } from "../schemas";
import { pressOf, startOf, telegramNameOf, type Message, type Press, type Update } from "../update";
import { senderOf, useConnectLink, type Sender } from "./link";
import {
  claimMessage,
  closeQuestion,
  droppedNote,
  lateQuestion,
  lockOpenQuestion,
  openQuestion,
  savedNotes,
  settleMessage,
  type OpenQuestion,
} from "./records";
import { isRefusal, saveDrafts } from "./save";
import { undoMessage } from "./undo";

/** AC-5.8: messages sent to the AI in a day, in the house's time zone. */
export const DAILY_LIMITS = { perPerson: 100, perHouse: 200 };

/** What handling a message needs from outside; tests pass their own. */
export type Bot = {
  telegram: Telegram;
  ai: Ai;
  /** Homi's own address, for links. */
  appUrl: string;
  /** In production only released parts of Homi can be used; elsewhere all of them. */
  onlyReleased: boolean;
  db?: Database;
  limits?: typeof DAILY_LIMITS;
};

export type Handled = {
  /** 409: the same message is being read right now, so Telegram tries later. */
  status: 200 | 409;
  /** The house something was saved in: notifications and calendars follow, as after any change. */
  savedIn?: string;
};

/**
 * One call from Telegram, from beginning to end (spec 016,
 * contracts/assistant.md "POST /api/telegram"; research R5, R6). Throws when
 * something failed before the answer was sent: Telegram then calls again, and
 * the message's record says where to go on.
 */
export async function handleUpdate(bot: Bot, update: Update): Promise<Handled> {
  const chat = update.message?.chat ?? update.callback_query?.message?.chat;
  const group = [chat, update.my_chat_member?.chat].find((each) => each && each.type !== "private");
  if (group) {
    // AC-5.4. It fails where the bot has already been taken out.
    await bot.telegram.leave(group.id).catch(() => undefined);
    return { status: 200 };
  }
  if (update.message?.from) return onMessage(bot, update.message);
  if (update.callback_query) return onPress(bot, update.callback_query);
  return { status: 200 };
}

// ---- A message ---------------------------------------------------------------------------------------

async function onMessage(bot: Bot, message: Message): Promise<Handled> {
  const from = message.from!;
  const chatId = message.chat.id;
  const start = startOf(message.text);
  if (start?.code) return connect(bot, chatId, from, start.code);

  const sender = await asVisitor(bot, (tx) => senderOf(tx, from.id));
  if (sender.state !== "linked") {
    await send(bot, chatId, closedFor(sender, bot));
    return { status: 200 };
  }

  const begun = await asSender(bot, sender.user, async (tx, house) => {
    if (!house.isOn) return { state: "unavailable" as const };
    return claimMessage(tx, house.current, { chatId, messageId: message.message_id });
  });
  switch (begun.state) {
    case "unavailable":
      await send(bot, chatId, closedMessage("unavailable", sender.language, bot.appUrl));
      return { status: 200 };
    case "busy":
      return { status: 409 };
    case "done":
      return { status: 200 };
    case "answer":
      return deliver(bot, sender.user, chatId, begun.id);
    case "read": {
      const notes = await read(bot, sender.user, begun.id, chatId, message);
      return deliver(bot, sender.user, chatId, begun.id, notes);
    }
  }
}

const closedFor = (sender: Exclude<Sender, { state: "linked" }>, { appUrl }: Bot): BotMessage =>
  sender.state === "off"
    ? closedMessage("off", sender.language, appUrl)
    : closedMessage("unknown", "he", appUrl);

/** "Start" with a code from Homi (AC-1.4, AC-1.5, AC-1.7). */
async function connect(
  bot: Bot,
  chatId: number,
  from: NonNullable<Message["from"]>,
  code: string,
): Promise<Handled> {
  const linked = await asVisitor(bot, (tx) =>
    useConnectLink(tx, {
      code,
      telegramUserId: from.id,
      telegramName: telegramNameOf(from),
    }),
  );
  if (linked.result === "linked") {
    const hello = await asSender(bot, linked.user, async (_, { current: { member, house } }) =>
      helloMessage({ name: member.displayName, house: house.name }, member.language, bot.appUrl),
    );
    await send(bot, chatId, hello);
  } else if (linked.result === "taken") {
    await send(bot, chatId, closedMessage("taken", linked.language, bot.appUrl));
  } else {
    // Someone who's connected already gets it in their own language.
    const sender = await asVisitor(bot, (tx) => senderOf(tx, from.id));
    const language: Language = sender.state === "unknown" ? "he" : sender.language;
    await send(bot, chatId, closedMessage("expired", language, bot.appUrl));
  }
  return { status: 200 };
}

/** Reads a message and settles it. Returns the notes with their words, which aren't kept. */
async function read(
  bot: Bot,
  user: SignedInUser,
  id: string,
  chatId: number,
  message: Message,
): Promise<Note[]> {
  const text = message.text;
  const settle = (notes: Note[]) =>
    asSender(bot, user, async (tx) => {
      await settleMessage(tx, id, "nothing", notes);
      return notes;
    });
  if (text === undefined) return settle([{ code: "only_text" }]);
  if (text.trim() === "" || text.startsWith("/")) return settle([{ code: "examples" }]);

  const before = await refusedIsFailed(bot, user, id, () =>
    asSender(bot, user, async (tx, house) => beforeReading(tx, house, bot, id, text)),
  );
  if ("notes" in before) return before.notes;

  const now = new Date(message.date * 1000);
  const [answer] = await Promise.all([
    readWithAi(bot, {
      instructions: INSTRUCTIONS,
      text: messageText({
        names: before.names,
        message: text,
        question: before.question?.waiting[0] ?? null,
        now,
        timeZone: before.timeZone,
      }),
    }),
    // Only a sign that Homi is on it.
    bot.telegram.typing(chatId).catch(() => undefined),
  ]);
  if (answer === null) {
    // AC-6.1. An open question stays open: this message may have been its answer.
    return failed(bot, user, id);
  }
  const after = await refusedIsFailed(bot, user, id, () =>
    asSender(bot, user, async (tx, house) =>
      afterReading(tx, house, { id, text, now, reading: answer, readWith: before }),
    ),
  );
  return after.notes;
}

type ReadWith = {
  question: OpenQuestion | null;
  wasLate: boolean;
  names: HouseNames;
  timeZone: string;
};

/** What doesn't need the AI: an answer that code can read, one that's too late, and the limit. */
async function beforeReading(
  tx: Transaction,
  { current, readNames }: SenderHouse,
  bot: Bot,
  id: string,
  text: string,
): Promise<{ notes: Note[] } | ReadWith> {
  const { member, house } = current;
  const names = await readNames();
  const question = await lockOpenQuestion(tx, member.id);
  if (question) {
    const answered = byText(question.waiting[0]!, text, names);
    if (answered) {
      await settleAnswer(tx, current, id, question, answered);
      return { notes: [] };
    }
  }
  const late = question ? null : await lateQuestion(tx, member.id, id);
  if (late && looksLikeAnswer(late.asksFor, text)) {
    await settleMessage(tx, id, "nothing", [{ code: "late" }]);
    return { notes: [{ code: "late" }] };
  }

  const dayStart = zonedMoment(todayIn(house.timeZone), "00:00", house.timeZone);
  const { perPerson, perHouse } = bot.limits ?? DAILY_LIMITS;
  const { rows } = await sql<{ allowed: boolean }>`select assistant.count_reading(
    ${id}::uuid, ${dayStart}::timestamptz, ${perPerson}::int, ${perHouse}::int) as allowed`.execute(
    tx,
  );
  if (!rows[0]!.allowed) {
    const told = await tx
      .selectFrom("assistant.messages")
      .select("id")
      .where("member_id", "=", member.id)
      .where("outcome", "=", "limit")
      .where("created_at", ">=", dayStart)
      .limit(1)
      .executeTakeFirst();
    // Said once a day; the rest of the day's messages get no answer (AC-5.8).
    const notes: Note[] = told ? [] : [{ code: "limit" }];
    await settleMessage(tx, id, "limit", notes);
    return { notes };
  }
  return { question, wasLate: late !== null, names, timeZone: house.timeZone };
}

const KIND_OF = {
  job: "task",
  items: "items",
  expense: "expense",
  "not-supported": null,
} as const;

/** From what the AI read to saved records and a question, in one transaction (AC-2.7). */
async function afterReading(
  tx: Transaction,
  { current }: SenderHouse,
  {
    id,
    text,
    now,
    reading,
    readWith,
  }: { id: string; text: string; now: Date; reading: Reading; readWith: ReadWith },
): Promise<{ notes: Note[] }> {
  // Reading took seconds: disconnected or turned off meanwhile counts (AC-5.5). Telegram calls
  // again, and the person is then told like anyone else who isn't connected.
  if (!(await isStillConnected(tx, current))) throw new AssistantError("off");
  // The labels are the ones the AI got; a name added since has none.
  const context = { names: readWith.names, message: text, now, timeZone: readWith.timeZone };
  // Another message may have answered or dropped it meanwhile.
  const open = await lockOpenQuestion(tx, current.member.id);
  const asked = open && open.id === readWith.question?.id ? open : null;
  if (asked && reading.answersQuestion) {
    const answered = byReading(asked.waiting[0]!, reading, context);
    if (answered) {
      await settleAnswer(tx, current, id, asked, answered);
      return { notes: [] };
    }
    // Meant as an answer, but not one that helps ("I don't remember"): asked once more.
    if (reading.things.every(({ kind }) => KIND_OF[kind] === asked.waiting[0]!.draft.kind)) {
      await closeQuestion(tx, asked.id);
      await openQuestion(tx, current, id, asked.waiting);
      await settleMessage(tx, id, "asked", []);
      return { notes: [] };
    }
  }

  const plan = planOf(reading, context);
  let notes = plan.notes;
  const isNothing = plan.ready.length === 0 && plan.waiting.length === 0;
  if (readWith.wasLate && isNothing && notes.every(({ code }) => code.startsWith("cannot"))) {
    notes = [{ code: "late" }];
  }
  // Something new instead of an answer, or a new question: one at a time (AC-3.3, AC-3.4).
  const dropped = asked ?? (plan.waiting.length > 0 ? open : null);
  if (dropped) {
    await closeQuestion(tx, dropped.id);
    notes = [...notes, droppedNote(dropped.waiting)];
  }

  await saveDrafts(tx, current.house.id, id, plan.ready);
  if (plan.waiting.length > 0) await openQuestion(tx, current, id, plan.waiting);
  await settleMessage(
    tx,
    id,
    plan.ready.length > 0 ? "added" : plan.waiting.length > 0 ? "asked" : "nothing",
    notes,
  );
  return { notes };
}

/** An answer to the open question: the thing is added, or the next part is asked (AC-3.3, AC-3.4). */
async function settleAnswer(
  tx: Transaction,
  current: CurrentMember,
  id: string,
  question: OpenQuestion,
  { draft, missing }: Answered,
): Promise<void> {
  await closeQuestion(tx, question.id);
  const isComplete = missing.length === 0;
  if (isComplete) await saveDrafts(tx, current.house.id, id, [draft]);
  const waiting: WaitingThing[] = [
    ...(isComplete ? [] : [{ draft, missing }]),
    ...question.waiting.slice(1),
  ];
  if (waiting.length > 0) await openQuestion(tx, current, id, waiting);
  await settleMessage(tx, id, isComplete ? "added" : "asked", []);
}

async function isStillConnected(tx: Transaction, { member }: CurrentMember): Promise<boolean> {
  const { isOn } = await getAssistantSettings(tx);
  const link = await tx
    .selectFrom("assistant.telegram_links")
    .select("id")
    .where("member_id", "=", member.id)
    .where("ended_at", "is", null)
    .executeTakeFirst();
  return isOn && link !== undefined;
}

async function readWithAi(
  bot: Bot,
  input: { instructions: string; text: string },
): Promise<Reading | null> {
  try {
    return await bot.ai.read(input);
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    log.warn("The assistant couldn't read a message.", {
      reason: error.reason,
      status: error.status,
    });
    return null;
  }
}

/**
 * Homi's own rules can still say no: a category deleted a moment ago, a day
 * that doesn't exist (AC-6.2). Then nothing was saved, and the person is told.
 */
async function refusedIsFailed<T>(
  bot: Bot,
  user: SignedInUser,
  id: string,
  step: () => Promise<T>,
): Promise<T | { notes: Note[] }> {
  try {
    return await step();
  } catch (error) {
    if (!isRefusal(error)) throw error;
    return { notes: await failed(bot, user, id) };
  }
}

const failed = (bot: Bot, user: SignedInUser, id: string): Promise<Note[]> =>
  asSender(bot, user, async (tx) => {
    const notes: Note[] = [{ code: "failed" }];
    await settleMessage(tx, id, "failed", notes);
    return notes;
  });

// ---- The answer ------------------------------------------------------------------------------------------

/**
 * Sends what's saved about a settled message: what was added, what there is to
 * say, and the open question. Each part is noted as it's sent, so a repeat goes
 * on from where it stopped.
 */
async function deliver(
  bot: Bot,
  user: SignedInUser,
  chatId: number,
  id: string,
  notes?: Note[],
): Promise<Handled> {
  const { answer, question, savedIn } = await asSender(bot, user, async (tx, house) => {
    const message = await tx
      .selectFrom("assistant.messages")
      .select(["notes", "answer_message_id"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    const waiting = await lockOpenQuestion(tx, house.current.member.id);
    const isItsOwn =
      waiting !== null &&
      waiting.questionMessageId === null &&
      (await tx
        .selectFrom("assistant.open_questions")
        .select("id")
        .where("id", "=", waiting.id)
        .where("message_id", "=", id)
        .executeTakeFirst()) !== undefined;
    const results = await readResults(tx, id);
    const names = await house.readNames();
    const things = await readThings(tx, house.current, names, results);
    const { language } = house.current.member;
    const toSay = notes ?? savedNotes(message.notes);
    return {
      answer:
        message.answer_message_id !== null
          ? null
          : things.length > 0
            ? addedMessage(things, toSay, { language, appUrl: bot.appUrl, messageId: id })
            : toSay.length > 0
              ? notesMessage(toSay, language, bot.appUrl)
              : null,
      question: isItsOwn
        ? {
            id: waiting.id,
            message: questionMessage(waiting.waiting[0]!, waiting.id, {
              language,
              names,
            }),
          }
        : null,
      savedIn: results.length > 0 ? house.current.house.id : undefined,
    };
  });

  if (answer) {
    const sent = await send(bot, chatId, answer);
    await asSender(bot, user, (tx) =>
      tx
        .updateTable("assistant.messages")
        .set({ answer_message_id: sent === null ? null : String(sent) })
        .where("id", "=", id)
        .execute(),
    );
  }
  const asked = question ? await send(bot, chatId, question.message) : null;
  await asSender(bot, user, async (tx) => {
    if (question && asked !== null) {
      await tx
        .updateTable("assistant.open_questions")
        .set({ question_message_id: String(asked) })
        .where("id", "=", question.id)
        .execute();
    }
    await tx
      .updateTable("assistant.messages")
      .set({ state: "answered" })
      .where("id", "=", id)
      .execute();
  });
  return { status: 200, savedIn };
}

/** Sends a message, in parts if it's too long for one; the last part has the buttons. */
async function send(
  bot: Bot,
  chatId: number,
  { text, buttons }: BotMessage,
): Promise<number | null> {
  const pieces = parts(text);
  for (const piece of pieces.slice(0, -1)) {
    if ((await bot.telegram.send(chatId, { text: piece, buttons: [] })) === null) return null;
  }
  return bot.telegram.send(chatId, { text: pieces.at(-1)!, buttons });
}

// ---- A button -----------------------------------------------------------------------------------------------

async function onPress(bot: Bot, press: Press): Promise<Handled> {
  // Telegram shows a waiting sign on the button until it's answered, whatever happened.
  let said: string | undefined;
  try {
    const chatId = press.message?.chat.id;
    const pressed = pressOf(press.data);
    const sender = await asVisitor(bot, (tx) => senderOf(tx, press.from.id));
    if (chatId === undefined) return { status: 200 };
    if (sender.state !== "linked") {
      await send(bot, chatId, closedFor(sender, bot));
      return { status: 200 };
    }
    const isOn = await asSender(bot, sender.user, async (_, house) => house.isOn);
    if (!isOn) {
      said = closedMessage("unavailable", sender.language, bot.appUrl).text;
      return { status: 200 };
    }
    if (pressed?.kind === "undo") {
      const undone = await undo(bot, sender.user, chatId, pressed.messageId);
      said = undone.said;
      return undone.handled;
    }
    if (pressed?.kind === "answer") {
      const answered = await answerByButton(
        bot,
        sender.user,
        { chatId, messageId: press.message!.message_id },
        pressed,
      );
      said = answered.said;
      return answered.handled;
    }
    return { status: 200 };
  } finally {
    await bot.telegram.answerPress(press.id, said).catch(() => undefined);
  }
}

type Pressed = { handled: Handled; said?: string };

async function undo(
  bot: Bot,
  user: SignedInUser,
  chatId: number,
  messageId: string,
): Promise<Pressed> {
  const { undone, language, houseId } = await asSender(bot, user, async (tx, house) => ({
    undone: await undoMessage(tx, house.current, await house.readNames(), messageId),
    language: house.current.member.language,
    houseId: house.current.house.id,
  }));
  const t = wordsIn(language);
  if (undone.result !== "undone") {
    const why = undone.result === "already" ? "undoneAlready" : "undoTooLate";
    return { handled: { status: 200 }, said: t(`assistant.bot.${why}`) };
  }
  const message = undoneMessage(undone.stayed, undone.deletedSince, {
    language,
    appUrl: bot.appUrl,
  });
  // It's undone whatever Telegram says now, so a failure here isn't tried again.
  await sayUndone(bot, chatId, undone.answerMessageId, message);
  return { handled: { status: 200, savedIn: houseId } };
}

async function sayUndone(bot: Bot, chatId: number, answerId: number | null, message: BotMessage) {
  try {
    if (answerId === null || parts(message.text).length > 1) await send(bot, chatId, message);
    else await bot.telegram.change(chatId, answerId, message);
  } catch {
    await send(bot, chatId, message).catch((error) => {
      log.warn("The assistant couldn't say that something was undone.", { error });
    });
  }
}

async function answerByButton(
  bot: Bot,
  user: SignedInUser,
  at: { chatId: number; messageId: number },
  { questionId, option }: { questionId: string; option: number },
): Promise<Pressed> {
  const answer = async () =>
    asSender(bot, user, async (tx, { current }) => {
      const question = await lockOpenQuestion(tx, current.member.id);
      if (question?.id !== questionId) {
        // Answered already: if the answer didn't arrive, it's sent now.
        const claimed = await tx
          .selectFrom("assistant.messages")
          .select("id")
          .where("chat_id", "=", String(at.chatId))
          .where("message_id", "=", String(at.messageId))
          .where("state", "=", "saved")
          .executeTakeFirst();
        return { id: claimed?.id ?? null, language: current.member.language };
      }
      const answered = byButton(question.waiting[0]!, option);
      if (!answered) return { id: null, language: current.member.language };
      // The question's own message stands for the press, which has no number of its own.
      const claim = await claimMessage(tx, current, at);
      if (claim.state !== "read") return { id: null, language: current.member.language };
      await settleAnswer(tx, current, claim.id, question, answered);
      return { id: claim.id, language: current.member.language };
    });

  let settled: { id: string | null; language: Language };
  try {
    settled = await answer();
  } catch (error) {
    if (!isRefusal(error)) throw error;
    // Nothing was saved: a category or list that's gone since it was asked.
    const language = await asSender(bot, user, async (tx, { current }) => {
      await closeQuestion(tx, questionId);
      return current.member.language;
    });
    await removeButtons(bot, at);
    await send(bot, at.chatId, notesMessage([{ code: "failed" }], language, bot.appUrl));
    return { handled: { status: 200 } };
  }
  await removeButtons(bot, at);
  if (settled.id === null) {
    return {
      handled: { status: 200 },
      said: `${wordsIn(settled.language)("assistant.bot.questionClosed")} ${wordsIn(settled.language)("assistant.bot.notes.late")}`,
    };
  }
  return { handled: await deliver(bot, user, at.chatId, settled.id) };
}

const removeButtons = (bot: Bot, { chatId, messageId }: { chatId: number; messageId: number }) =>
  bot.telegram.removeButtons(chatId, messageId).catch(() => undefined);

// ---- Who it runs as --------------------------------------------------------------------------------------------

const asVisitor = <T>(bot: Bot, fn: (tx: Transaction) => Promise<T>): Promise<T> =>
  withVisitorTransaction(fn, bot.db);

type SenderHouse = {
  current: CurrentMember;
  /** Read only where they're needed: most steps don't. */
  readNames: () => Promise<HouseNames>;
  /** Whether the assistant is released (FR-016). */
  isOn: boolean;
};

/** One transaction as the person who wrote, with the same rules as on their own screen (AC-5.1). */
const asSender = <T>(
  bot: Bot,
  user: SignedInUser,
  fn: (tx: Transaction, house: SenderHouse) => Promise<T>,
): Promise<T> =>
  withUserTransaction(
    user,
    async (tx) => {
      const current = await requireAdult(tx);
      const switches = bot.onlyReleased ? await readReleaseSwitches(tx) : null;
      const isReleased = (feature: Parameters<ReleaseSwitches["get"]>[0]) =>
        switches === null || (switches.get(feature) ?? false);
      const readNames = () =>
        readHouseNames(tx, current, {
          tasks: isReleased("tasks"),
          shopping: isReleased("shopping"),
          money: isReleased("finance"),
        });
      return fn(tx, { current, readNames, isOn: isReleased("assistant") });
    },
    bot.db,
  );
