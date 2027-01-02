import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { deleteExpense } from "@/modules/finance";
import { addItem, setChecked } from "@/modules/shopping";
import { answerTask, updateTask, getTask } from "@/modules/tasks";

import type { Person } from "../fakes/telegram-server";
import {
  answering,
  at,
  expense,
  inDays,
  items,
  job,
  members,
  reading,
  startAssistantWorld,
  type AssistantHouse,
  type AssistantWorld,
} from "./assistant-world";
import { Fixtures, requireSupabaseApi } from "./fixtures";

// Spec 016, User Stories 3 and 4: asking for what's missing, and Undo.

const fixtures = new Fixtures();
let world: AssistantWorld;
let house: AssistantHouse;
let noa: Person;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startAssistantWorld(fixtures);
});
afterAll(async () => {
  await world.close();
  await fixtures.cleanUp();
});
beforeEach(async () => {
  house = await world.house("Asking");
  noa = await world.connect(house.adult);
});

const write = (text: string) => world.telegram.write(noa, text);
const press = (button: string, message = world.last(noa)) =>
  world.telegram.press(noa, message, button);
const buttons = () => world.last(noa).buttons.map(({ text }) => text);
/** Passes the time an open question has. */
const agesQuestion = (past = "1 minute") =>
  sql`update assistant.open_questions
      set created_at = created_at - interval '2 hours', expires_at = now() - ${past}::interval
      where house_id = ${house.houseId} and closed_at is null`.execute(fixtures.db);
const waitingRows = async () =>
  (
    await sql<{ waiting: unknown }>`select waiting from assistant.open_questions
      where house_id = ${house.houseId} order by created_at`.execute(fixtures.db)
  ).rows.map(({ waiting }) => waiting);

describe("asking when something is missing", () => {
  it("016 AC-3.1 an expense without an amount isn't saved, and the answer is its amount", async () => {
    await write("שילמתי לאינסטלטור");
    expect((await world.contents(house.houseId)).expenses).toEqual([]);
    expect(world.last(noa).text).toBe("How much was it, in shekels? (אינסטלטור)");
    const asked = world.ai.requests.length;
    await write("350");
    const { expenses } = await world.contents(house.houseId);
    expect(expenses).toEqual([
      expect.objectContaining({
        amount: 35000,
        category_id: house.adult.categories.home_maintenance,
      }),
    ]);
    // A number needs no AI.
    expect(world.ai.requests).toHaveLength(asked);
    expect(await waitingRows()).toEqual([null]);
  });

  it("016 AC-3.1 an amount the message doesn't have is never saved, whatever the AI says", async () => {
    world.ai.answerWith(reading(expense("999", ["food_out"], "Pizza")));
    await write("paid for pizza");
    expect((await world.contents(house.houseId)).expenses).toEqual([]);
    expect(world.last(noa).text).toContain("How much was it");
  });

  it("016 AC-3.1 an amount in words is saved only after Yes, and dollars never", async () => {
    await write("שילמתי מאתיים על מתנה לגננת");
    expect(world.last(noa).text).toMatch(/^Was it .*200/);
    expect((await world.contents(house.houseId)).expenses).toEqual([]);
    await press(buttons()[0]!);
    expect((await world.contents(house.houseId)).expenses).toMatchObject([{ amount: 20000 }]);

    await write("paid 50 dollars for a book");
    expect(world.last(noa).text).toContain("I only add shekels");
    expect((await world.contents(house.houseId)).expenses).toHaveLength(1);
  });

  it("016 AC-3.2 an unclear category gets a button for each likely one", async () => {
    world.ai.answerWith(reading(expense("120", ["gifts_events", "leisure"], "Concert")));
    await write("120 for the concert");
    expect(world.last(noa).text).toBe("Which category? (Concert)");
    expect(buttons()).toEqual(["Gifts and events", "Leisure"]);
    await press("Leisure");
    expect((await world.contents(house.houseId)).expenses).toMatchObject([
      { amount: 12000, category_id: house.adult.categories.leisure },
    ]);
    // The question's buttons are gone.
    expect(world.telegram.botMessages(noa).at(-2)!.buttons).toEqual([]);
  });

  it("016 AC-3.2 a name that nobody has, or two have, is asked about", async () => {
    await write("רותי לוקחת את נועם לחוג מחר בארבע");
    expect(world.last(noa).text).toBe(
      "I don't know anyone called רותי in the house. Who does it? (חוג)",
    );
    // A kid can't do a task, so there's no button for one.
    expect(buttons().sort()).toEqual(["Dan", "Noa", "Nobody"]);
    await press("Dan");
    expect((await world.contents(house.houseId)).tasks).toMatchObject([
      { title: "חוג", assignee_id: house.admin.memberId, status: "waiting" },
    ]);

    await fixtures.memberWithLogin(house.houseId, "adult", "Dan");
    world.ai.answerWith(reading(job("Judo", { assignee: members("Dan") })));
    await write("Dan takes them to judo");
    expect(buttons()).toEqual(["Dan", "Dan", "Nobody"]);
  });

  it("016 AC-2.2 a visit without a time is asked about, and No time makes it a to-do", async () => {
    await write("רופא שיניים ביום שלישי");
    expect(world.last(noa).text).toBe("What time? (רופא שיניים)");
    await press("No time");
    await write("רופא שיניים ביום שלישי");
    await write("16:30");
    const { tasks } = await world.contents(house.houseId);
    expect(tasks.map(({ type }) => type)).toEqual(["todo", "appointment"]);
  });

  it("016 AC-3.3 what's complete is added at once, and the rest asked one at a time", async () => {
    world.ai.answerWith(
      reading(
        items(["Milk"]),
        expense("", ["food_out"], "Pizza"),
        job("Dentist", { day: inDays(1), isVisit: true }),
      ),
    );
    await write("several");
    expect((await world.contents(house.houseId)).items).toHaveLength(1);
    const [added, question] = world.telegram.botMessages(noa).slice(-2);
    expect(added!.text).toContain("Supermarket: Milk");
    expect(question!.text).toBe("How much was it, in shekels? (Pizza)");
    await write("85");
    expect((await world.contents(house.houseId)).expenses).toHaveLength(1);
    expect(world.last(noa).text).toBe("What time? (Dentist)");
    await write("16:00");
    expect((await world.contents(house.houseId)).tasks).toMatchObject([{ type: "appointment" }]);
    expect(world.last(noa).text).toMatch(/^Added:/);
  });

  it("016 AC-3.3 a thing that misses two parts is asked about twice and saved once", async () => {
    world.ai.answerWith(reading(expense("", ["food_out", "leisure"], "Evening out")));
    await write("paid for the evening out");
    await write("240");
    expect(world.last(noa).text).toBe("Which category? (Evening out)");
    expect((await world.contents(house.houseId)).expenses).toEqual([]);
    await press("Food out");
    expect((await world.contents(house.houseId)).expenses).toHaveLength(1);
  });

  it("016 AC-3.4 an answer in a sentence is read with the question, and changes nothing else", async () => {
    await write("שילמתי לאינסטלטור");
    world.ai.answerWith(answering(expense("350", ["leisure"], "Something else")));
    await write("it was 350 I think");
    expect(world.ai.requests.at(-1)).toContain('about the expense "אינסטלטור"');
    expect((await world.contents(house.houseId)).expenses).toMatchObject([
      { amount: 35000, category_id: house.adult.categories.home_maintenance },
    ]);
  });

  it("016 AC-3.4 an answer that doesn't help is asked again, not dropped", async () => {
    await write("שילמתי לאינסטלטור");
    world.ai.answerWith(answering());
    await write("I don't remember");
    expect(world.last(noa).text).toBe("How much was it, in shekels? (אינסטלטור)");
    await write("350");
    expect((await world.contents(house.houseId)).expenses).toHaveLength(1);
  });

  it("016 AC-3.4 something new instead is handled, and the bot says what wasn't added", async () => {
    await write("שילמתי לאינסטלטור");
    const question = world.last(noa);
    await write("milk, 2 breads and eggs");
    const { items: found, expenses } = await world.contents(house.houseId);
    expect(found).toHaveLength(3);
    expect(expenses).toEqual([]);
    expect(world.last(noa).text).toContain("Not added: אינסטלטור.");
    expect(await waitingRows()).toEqual([null]);
    // Its number is now a message of its own.
    expect(question.buttons).toEqual([]);
  });

  it("016 AC-3.4 a button of a question that's over says so and adds nothing", async () => {
    await write("רופא שיניים ביום שלישי");
    const question = world.last(noa);
    const data = question.buttons[0]!;
    await write("16:30");
    question.buttons = [data];
    await press("No time", question);
    expect(world.telegram.pressAnswers.at(-1)).toContain("This question isn't open any more.");
    expect((await world.contents(house.houseId)).tasks).toHaveLength(1);
  });

  it("016 AC-3.4 two presses of the same button at once add one thing", async () => {
    await write("רופא שיניים ביום שלישי");
    const question = world.last(noa);
    const press1 = world.telegram.pressUpdate(noa, question, question.buttons[0]!.press!);
    const press2 = world.telegram.pressUpdate(noa, question, question.buttons[0]!.press!);
    await Promise.all([world.telegram.raw(press1), world.telegram.raw(press2)]);
    expect((await world.contents(house.houseId)).tasks).toHaveLength(1);
  });

  it("016 AC-3.5 an answer that comes too late gets a clear line, and nothing is added", async () => {
    await write("שילמתי לאינסטלטור");
    await agesQuestion();
    await write("350");
    expect((await world.contents(house.houseId)).expenses).toEqual([]);
    expect(world.last(noa).text).toContain("Please write it again in one message");
    // Only the first one: after that it's a message like any other.
    const asked = world.ai.requests.length;
    await write("350");
    expect(world.ai.requests).toHaveLength(asked + 1);
  });

  it("016 AC-3.5 the database forgets a question nobody answered, by itself", async () => {
    await write("שילמתי לאינסטלטור");
    expect(JSON.stringify(await waitingRows())).toContain("אינסטלטור");
    await sql`select assistant.forget_expired()`.execute(fixtures.db);
    expect(JSON.stringify(await waitingRows())).toContain("אינסטלטור");
    await agesQuestion();
    await sql`select assistant.forget_expired()`.execute(fixtures.db);
    expect(await waitingRows()).toEqual([null]);
    await write("350");
    expect(world.last(noa).text).toContain("Please write it again in one message");
  });

  it("016 AC-3.6 what it can't do changes nothing, and it says what it can", async () => {
    for (const [text, answer] of [
      ["היי מה נשמע", "I can add tasks"],
      ["מה יש מחר?", "I can't answer questions"],
      ["תמחקי את רופא השיניים", "I can't change or delete"],
      ["חופשה באילת 3-7 באוגוסט", "I can't add events"],
      ["להוציא את הזבל כל יום ראשון", "I can't add things that repeat"],
    ] as const) {
      await write(text);
      expect(world.last(noa).text).toContain(answer);
      expect(buttons()).toEqual(["Open Homi"]);
    }
    expect(await world.contents(house.houseId)).toEqual({ tasks: [], expenses: [], items: [] });
  });
});

describe("Undo", () => {
  const ALL = "dentist for נועם Tuesday at 4, we're out of milk, and I paid 240 at the supermarket";

  it("016 AC-4.1 everything the message added is deleted, kept, and the answer says so", async () => {
    await write(ALL);
    const before = await world.contents(house.houseId);
    const answer = world.last(noa);
    await press("Undo");
    expect(await world.contents(house.houseId)).toEqual({ tasks: [], expenses: [], items: [] });
    // The same message in the chat, changed.
    expect(world.last(noa).messageId).toBe(answer.messageId);
    expect(answer.text).toBe("Undone.");
    expect(answer.buttons).toEqual([]);
    // Kept, as when it's deleted in Homi.
    const { rows } = await sql<{ n: number }>`select
      (select count(*) from tasks.tasks where id = ${before.tasks[0]!.id} and deleted_at is not null)
      + (select count(*) from finance.expenses where id = ${before.expenses[0]!.id} and deleted_at is not null)
      + (select count(*) from shopping.trip_items where id = ${before.items[0]!.id} and deleted_at is not null)
      as n`.execute(fixtures.db);
    expect(Number(rows[0]!.n)).toBe(3);
  });

  it("016 AC-4.1 an item whose quantity changed gets the earlier one back", async () => {
    world.ai.answerWith(reading(items(["Milk 2", "Bread"])), reading(items(["milk 5", "bread 3"])));
    await write("first");
    await write("second");
    await press("Undo");
    const { items: found } = await world.contents(house.houseId);
    expect(Object.fromEntries(found.map(({ name, quantity }) => [name, quantity]))).toEqual({
      Milk: "2",
      Bread: null,
    });
  });

  it("016 AC-4.2 what was changed or used since stays, with a link, and the rest is undone", async () => {
    world.ai.answerWith(
      reading(
        job("Edited"),
        job("Untouched"),
        job("Accepted", { day: inDays(1), time: at(5), assignee: members("Dan") }),
        expense("10", ["food_out"], "Coffee"),
        items(["Milk", "Eggs"]),
      ),
    );
    await write("several for 10");
    const { tasks, items: found } = await world.contents(house.houseId);
    const idOf = (title: string) => tasks.find((task) => task.title === title)!.id;
    await world.as(house.adult, async (tx) => {
      const task = await getTask(tx, idOf("Edited"));
      await updateTask(tx, task.id, { title: "Edited again" });
      await setChecked(tx, found.find(({ name }) => name === "Milk")!.id, true);
    });
    await world.as(house.admin, (tx) =>
      answerTask(tx, idOf("Accepted"), { answer: "accept", seenStatus: "waiting" }),
    );
    await press("Undo");
    const left = await world.contents(house.houseId);
    expect(left.tasks.map(({ title }) => title).sort()).toEqual(["Accepted", "Edited again"]);
    expect(left.items.map(({ name }) => name)).toEqual(["Milk"]);
    expect(left.expenses).toEqual([]);
    const { text, buttons: links } = world.last(noa);
    expect(text).toContain("These stayed");
    expect(text).toContain("Edited again");
    expect(text).toContain("Supermarket: Milk");
    expect(text).not.toContain("Untouched");
    expect(links).toHaveLength(3);
  });

  it("016 AC-4.2 something already deleted in Homi doesn't stop the rest", async () => {
    await write(ALL);
    const { expenses } = await world.contents(house.houseId);
    await world.as(house.adult, (tx) => deleteExpense(tx, expenses[0]!.id));
    await press("Undo");
    expect(await world.contents(house.houseId)).toEqual({ tasks: [], expenses: [], items: [] });
    expect(world.last(noa).text).toContain("Deleted in Homi since");
  });

  it("016 AC-4.3 a second Undo, or one after 24 hours, changes nothing and says why", async () => {
    await write("I need to fix the sink");
    const answer = world.last(noa);
    const undo = answer.buttons[0]!;
    await press("Undo");
    await world.telegram.raw(world.telegram.pressUpdate(noa, answer, undo.press!));
    expect(world.telegram.pressAnswers.at(-1)).toBe("This was already undone.");

    await write("milk, 2 breads and eggs");
    await world.ageMessages(house.houseId, 25);
    await press("Undo");
    expect(world.telegram.pressAnswers.at(-1)).toContain("more than 24 hours");
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
  });

  it("016 AC-4.1 undone even when Telegram can't change the answer", async () => {
    await write("I need to fix the sink");
    world.telegram.failNext("editMessageText");
    expect(await press("Undo")).toBe(200);
    expect((await world.contents(house.houseId)).tasks).toEqual([]);
    expect(world.last(noa).text).toBe("Undone.");
  });

  it("016 FR-008 Undo reaches only its own message: what someone added in Homi stays", async () => {
    await world.as(house.adult, (tx) => addItem(tx, { tripId: house.list.tripId, name: "Salt" }));
    await write("milk, 2 breads and eggs");
    await press("Undo");
    expect((await world.contents(house.houseId)).items.map(({ name }) => name)).toEqual(["Salt"]);
  });
});
