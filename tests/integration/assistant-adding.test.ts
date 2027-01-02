import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getExpense } from "@/modules/finance";
import { getTask } from "@/modules/tasks";

import {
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
import type { Person } from "../fakes/telegram-server";

// Spec 016, User Story 2: a message becomes the same records as Homi's own forms make.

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
  house = await world.house("Adding");
  noa = await world.connect(house.adult);
});

/** The thing a link in the last answer opens. */
const linked = (path: string) =>
  world
    .last(noa)
    .buttons.flatMap(({ url }) => (url?.includes(path) ? [url.split("/").at(-1)!] : []));

describe("adding from a message", () => {
  it("016 AC-2.1 several things in one message are all added, and the answer lists each", async () => {
    await world.telegram.write(
      noa,
      "dentist for נועם Tuesday at 4, we're out of milk, and I paid 240 at the supermarket",
    );
    const { tasks, items: found, expenses } = await world.contents(house.houseId);
    expect(tasks.map(({ title, type }) => [title, type])).toEqual([["Dentist", "appointment"]]);
    expect(found.map(({ name }) => name)).toEqual(["milk"]);
    expect(expenses.map(({ amount }) => amount)).toEqual([24000]);

    const { text, buttons } = world.last(noa);
    expect(text).toMatch(
      /^Added:\n• Appointment: Dentist \(.*16:00 · for נועם · nobody has taken it yet\)/,
    );
    expect(text).toContain("• Supermarket: milk");
    expect(text).toMatch(
      /• Expense: .*240.* \(Supermarket and pharmacy · must · paid by you · on .*\)/,
    );
    expect(buttons.map((button) => button.text)).toEqual([
      "Undo",
      "Open: Dentist",
      "Open: Supermarket",
      "Open: Supermarket",
    ]);
    // Notifications and calendars follow, as after any change.
    expect(world.saved.at(-1)).toBe(house.houseId);
  });

  it("016 AC-2.1 the answer is in the member's own language", async () => {
    await sql`update identity.members set language = 'he' where id = ${house.adult.memberId}`.execute(
      fixtures.db,
    );
    await world.telegram.write(noa, "I need to fix the sink");
    expect(world.last(noa).text).toContain("Fix the sink");
    expect(world.last(noa).text).toMatch(/^[א-ת]/);
  });

  it("016 AC-2.2 a day and a time make an appointment, a day alone a to-do with a due date", async () => {
    world.ai.answerWith(
      reading(
        job("Judo", { day: inDays(1), time: at(5) }),
        job("Pay the rent", { day: inDays(2) }),
        job("Change a bulb"),
      ),
    );
    await world.telegram.write(noa, "several");
    const { tasks } = await world.contents(house.houseId);
    expect(Object.fromEntries(tasks.map(({ title, type }) => [title, type]))).toEqual({
      Judo: "appointment",
      "Pay the rent": "todo",
      "Change a bulb": "todo",
    });
    const rent = await world.as(house.adult, (tx) =>
      getTask(tx, tasks.find(({ title }) => title === "Pay the rent")!.id),
    );
    expect(rent.dueOn).not.toBeNull();
  });

  it("016 AC-2.4 mine is accepted, another adult's waits for them, and nobody's is open", async () => {
    world.ai.answerWith(
      reading(
        job("Mine", { assignee: { kind: "me" } }),
        job("Theirs", { assignee: members("Dan") }),
        job("Open"),
      ),
    );
    await world.telegram.write(noa, "several");
    const { tasks } = await world.contents(house.houseId);
    const by = Object.fromEntries(tasks.map((task) => [task.title, task]));
    expect(by.Mine).toMatchObject({ status: "accepted", assignee_id: house.adult.memberId });
    expect(by.Theirs).toMatchObject({ status: "waiting", assignee_id: house.admin.memberId });
    expect(by.Open).toMatchObject({ status: "open", assignee_id: null });
    expect(world.last(noa).text).toContain("waiting for Dan to accept");
    // Dan is told, as for any task.
    const { rows } = await sql<{ n: number }>`
      select count(*)::int as n from notifications.queue
      where house_id = ${house.houseId} and member_id = ${house.admin.memberId}`.execute(
      fixtures.db,
    );
    expect(rows[0]!.n).toBe(1);
  });

  it("016 AC-2.5 items follow the list's own rules: added, a new quantity, already there", async () => {
    world.ai.answerWith(reading(items(["Milk", "Bread 2"])));
    await world.telegram.write(noa, "first");
    world.ai.answerWith(reading(items(["milk 3", "bread", "eggs"])));
    await world.telegram.write(noa, "second");
    const { items: found } = await world.contents(house.houseId);
    expect(Object.fromEntries(found.map(({ name, quantity }) => [name, quantity]))).toEqual({
      Milk: "3",
      Bread: "2",
      eggs: null,
    });
    const { text } = world.last(noa);
    expect(text).toContain("• Supermarket: eggs");
    expect(text).toContain("• Supermarket, new quantity: Milk (3)");
    expect(text).toContain("• Already on Supermarket: Bread (2)");
  });

  it("016 AC-2.5 nothing to undo when everything was there already", async () => {
    world.ai.answerWith(reading(items(["Milk"])), reading(items(["Milk"])));
    await world.telegram.write(noa, "first");
    await world.telegram.write(noa, "second");
    expect(world.last(noa).buttons.map(({ text }) => text)).toEqual(["Open in Homi"]);
  });

  it("016 AC-2.6 an expense has Homi's own defaults, and only a store the house has", async () => {
    await sql`insert into finance.stores (house_id, name) values (${house.houseId}, 'Shuk')`.execute(
      fixtures.db,
    );
    world.ai.answerWith(
      reading(
        expense("85", ["food_out"], "Pizza", { paidBy: { kind: "not-said" } }),
        expense("40.50", ["supermarket"], "", {
          paidBy: members("Dan"),
          must: "no",
          store: "s:Shuk",
        }),
      ),
    );
    await world.telegram.write(noa, "85 pizza, Dan paid 40.50 at the Shuk");
    const { expenses } = await world.contents(house.houseId);
    expect(expenses).toHaveLength(2);
    const [shuk, pizza] = [...expenses].sort((a, b) => a.amount - b.amount);
    expect(pizza).toMatchObject({
      amount: 8500,
      paid_by: house.adult.memberId,
      is_must: true,
      category_id: house.adult.categories.food_out,
    });
    expect(shuk).toMatchObject({ amount: 4050, paid_by: house.admin.memberId, is_must: false });
    const details = await world.as(house.adult, (tx) => getExpense(tx, shuk!.id));
    expect(details.store?.name).toBe("Shuk");
  });

  it("016 AC-2.7 when one of several can't be saved none is, and the bot says so", async () => {
    // A category deleted while the message was read.
    const release = world.ai.hold();
    world.ai.answerWith(reading(job("Judo"), items(["Milk"]), expense("85", ["food_out"])));
    const sent = world.telegram.write(noa, "several and 85");
    await expect.poll(() => world.ai.requests.at(-1)).toContain("several and 85");
    await sql`update finance.categories set deleted_at = now()
              where id = ${house.adult.categories.food_out!}`.execute(fixtures.db);
    release();
    expect(await sent).toBe(200);
    expect(await world.contents(house.houseId)).toEqual({ tasks: [], expenses: [], items: [] });
    expect(world.last(noa).text).toContain("it wasn't added");
  });

  it("016 AC-2.8 the writer is the author of everything", async () => {
    await world.telegram.write(
      noa,
      "dentist for נועם Tuesday at 4, we're out of milk, and I paid 240 at the supermarket",
    );
    const { tasks, items: found, expenses } = await world.contents(house.houseId);
    for (const row of [...tasks, ...found, ...expenses]) {
      expect(row.created_by).toBe(house.adult.memberId);
    }
  });

  it("016 AC-2.9 the same message delivered again adds and says nothing more", async () => {
    const update = world.telegram.messageUpdate(noa, "milk, 2 breads and eggs");
    expect(await world.telegram.raw(update)).toBe(200);
    const said = world.said(noa).length;
    const asked = world.ai.requests.length;
    expect(await world.telegram.raw(update)).toBe(200);
    expect(world.said(noa)).toHaveLength(said);
    expect(world.ai.requests).toHaveLength(asked);
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
  });

  it("016 AC-2.9 delivered again while it's being read: Telegram is told to come back", async () => {
    const release = world.ai.hold();
    const update = world.telegram.messageUpdate(noa, "milk, 2 breads and eggs");
    const before = world.ai.requests.length;
    const first = world.telegram.raw(update);
    await expect.poll(() => world.ai.requests.length).toBe(before + 1);
    expect(await world.telegram.raw(update)).toBe(409);
    release();
    expect(await first).toBe(200);
    expect(await world.telegram.raw(update)).toBe(200);
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
  });

  it("016 AC-2.9 saved but not answered: the next delivery sends the answer and adds nothing", async () => {
    world.telegram.failNext("sendMessage");
    const update = world.telegram.messageUpdate(noa, "milk, 2 breads and eggs");
    expect(await world.telegram.raw(update)).toBe(500);
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
    const asked = world.ai.requests.length;
    expect(await world.telegram.raw(update)).toBe(200);
    expect(world.last(noa).text).toMatch(/^Added:/);
    expect(world.ai.requests).toHaveLength(asked);
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
  });

  it("016 AC-2.9 cut off before saving: read once more, and then no more", async () => {
    const update = world.telegram.messageUpdate(noa, "milk, 2 breads and eggs");
    const { chat, message_id: number } = update.message;
    const cutOff = (attempts: number) =>
      sql`insert into assistant.messages (house_id, member_id, chat_id, message_id, attempts, claimed_at)
          values (${house.houseId}, ${house.adult.memberId}, ${chat.id}, ${number}, ${attempts},
                  now() - interval '2 minutes')
          on conflict (chat_id, message_id) do update
          set state = 'working', outcome = null, attempts = ${attempts},
              claimed_at = now() - interval '2 minutes'`.execute(fixtures.db);
    await cutOff(2);
    expect(await world.telegram.raw(update)).toBe(200);
    expect(world.last(noa).text).toContain("it wasn't added");
    expect((await world.contents(house.houseId)).items).toEqual([]);

    const next = world.telegram.messageUpdate(noa, "milk, 2 breads and eggs");
    Object.assign(update, next);
    await sql`insert into assistant.messages (house_id, member_id, chat_id, message_id, claimed_at)
              values (${house.houseId}, ${house.adult.memberId}, ${chat.id},
                      ${next.message.message_id}, now() - interval '2 minutes')`.execute(
      fixtures.db,
    );
    expect(await world.telegram.raw(next)).toBe(200);
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
  });

  it("016 AC-2.10 each link opens the thing itself, or its list", async () => {
    await world.telegram.write(
      noa,
      "dentist for נועם Tuesday at 4, we're out of milk, and I paid 240 at the supermarket",
    );
    const { tasks, expenses } = await world.contents(house.houseId);
    expect(linked("/tasks/")).toEqual([tasks[0]!.id]);
    expect(linked("/money/expenses/")).toEqual([expenses[0]!.id]);
    expect(linked("/shopping/lists/")).toEqual([house.list.id]);
  });

  it("016 AC-2.1 a hundred items are one answer that fits Telegram", async () => {
    const many = Array.from({ length: 100 }, (_, n) => `${"long name ".repeat(5)}${n} x`);
    world.ai.answerWith(reading(items(many)));
    expect(await world.telegram.write(noa, "many")).toBe(200);
    expect((await world.contents(house.houseId)).items).toHaveLength(100);
    expect(world.last(noa).buttons[0]!.text).toBe("Undo");
  });
});
