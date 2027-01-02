import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withVisitorTransaction } from "@/lib/db/transaction";
import {
  createConnectLink,
  disconnectTelegram,
  eraseMember,
  getAssistantSettings,
  getMyTelegram,
  releaseHouse,
  releaseMember,
  setAssistant,
} from "@/modules/assistant";
import { useConnectLink as openConnectLink } from "@/modules/assistant/commands/link";

import { startAssistantWorld, type AssistantHouse, type AssistantWorld } from "./assistant-world";
import { ASSISTANT_TABLES, Fixtures, requireSupabaseApi } from "./fixtures";

// Spec 016, User Story 1, AC-5.5 and AC-5.9: turning it on, and whose Telegram is whose.

const fixtures = new Fixtures();
let world: AssistantWorld;
let house: AssistantHouse;
let other: AssistantHouse;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startAssistantWorld(fixtures);
  house = await world.house("Link A", { on: false });
  other = await world.house("Link B");
});
afterAll(async () => {
  await world.close();
  await fixtures.cleanUp();
});

/** Makes every unused link of a house older than its 10 minutes. */
const agesLinks = (houseId: string) =>
  sql`update assistant.connect_links
      set created_at = now() - interval '11 minutes', expires_at = now() - interval '1 minute'
      where house_id = ${houseId} and used_at is null`.execute(fixtures.db);

describe("turning the assistant on", () => {
  it("016 AC-1.1 it's off until an admin turns it on, and the screen says who did", async () => {
    expect(await world.as(house.adult, getAssistantSettings)).toEqual({
      isOn: false,
      changed: null,
    });
    await world.as(house.admin, (tx) => setAssistant(tx, { on: true }));
    const { isOn, changed } = await world.as(house.adult, getAssistantSettings);
    expect(isOn).toBe(true);
    expect(changed).toEqual({ by: "Dan", at: expect.any(Date) as Date });
    expect((await world.as(other.adult, getAssistantSettings)).isOn).toBe(true);
  });

  it("016 AC-1.2 an adult who isn't an admin can't, in the module or in the database", async () => {
    await expect(
      world.as(house.adult, (tx) => setAssistant(tx, { on: false })),
    ).rejects.toMatchObject({ code: "not_admin" });
    const changed = await world.as(house.adult, (tx) =>
      tx.updateTable("assistant.house_settings").set({ is_on: false }).executeTakeFirst(),
    );
    expect(changed.numUpdatedRows).toBe(0n);
    expect((await world.as(house.adult, getAssistantSettings)).isOn).toBe(true);
  });

  it("016 AC-1.3 no connect link while it's off", async () => {
    await world.as(house.admin, (tx) => setAssistant(tx, { on: false }));
    expect(await world.as(house.adult, getMyTelegram)).toEqual({ houseIsOn: false, linked: null });
    await expect(world.as(house.adult, createConnectLink)).rejects.toMatchObject({ code: "off" });
    await world.as(house.admin, (tx) => setAssistant(tx, { on: true }));
  });
});

describe("connecting a Telegram account", () => {
  it("016 AC-1.4 Start connects it, and the bot says who and which house", async () => {
    const noa = await world.connect(house.adult);
    expect(world.last(noa).text).toBe(
      "Hi Noa! You're connected to Link A.\n\nWrite what you want to add, for example:\n• milk, 2 breads and eggs\n• dentist for Noam Tuesday at 4",
    );
    expect(world.last(noa).buttons[0]!.url).toContain("http://localhost:3000");
    // AC-1.6: the person sees which one, and since when.
    const { linked } = await world.as(house.adult, getMyTelegram);
    expect(linked).toEqual({ name: `@${noa.username}`, since: expect.any(Date) as Date });
    // Nobody else in the house sees it.
    expect((await world.as(house.admin, getMyTelegram)).linked).toBeNull();
  });

  it("016 AC-1.5 a link that was used, is old, was replaced or was made up connects nobody", async () => {
    const used = await world.codeFor(house.admin);
    const first = world.person();
    await world.telegram.write(first, `/start ${used}`);
    const replaced = await world.codeFor(house.admin);
    await world.codeFor(house.admin);
    const old = await world.codeFor(house.admin);
    await agesLinks(house.houseId);
    for (const code of [used, replaced, old, "made-up"]) {
      const someone = world.person();
      await world.telegram.write(someone, `/start ${code}`);
      expect(world.last(someone).text, code).toContain("הקישור");
      await world.telegram.write(someone, "milk");
      expect(world.said(someone)).toHaveLength(2);
    }
    // Someone who's connected is told in their own language, and stays connected.
    await world.telegram.write(first, `/start ${used}`);
    expect(world.last(first).text).toBe(
      'This link doesn\'t work any more. In Homi, tap "Connect Telegram" again.',
    );
    expect((await world.as(house.admin, getMyTelegram)).linked?.name).toBe(`@${first.username}`);
  });

  it("016 AC-1.5 a link isn't stored: only what can be checked against it", async () => {
    const code = await world.codeFor(house.adult);
    const { rows } = await sql<{ text: string }>`
      select to_jsonb(c)::text as text from assistant.connect_links c
      union all select to_jsonb(a)::text from platform.audit_log a
      where a.house_id = ${house.houseId}`.execute(fixtures.db);
    expect(rows.length).toBeGreaterThan(0);
    for (const { text } of rows) expect(text).not.toContain(code);
  });

  it("016 AC-1.6 Disconnect works at once", async () => {
    const noa = await world.connect(house.adult);
    await world.as(house.adult, disconnectTelegram);
    expect((await world.as(house.adult, getMyTelegram)).linked).toBeNull();
    await world.telegram.write(noa, "milk, 2 breads and eggs");
    expect(world.last(noa).text).toContain("שלום");
    expect((await world.contents(house.houseId)).items).toEqual([]);
    // Without a link there's nothing to do.
    await world.as(house.adult, disconnectTelegram);
  });

  it("016 AC-1.7 an account that's another member's stays theirs, and the bot doesn't say whose", async () => {
    const ruth = await world.connect(other.adult);
    await world.connect(house.adult, ruth);
    expect(world.last(ruth).text).toBe(
      "This Telegram account is already connected to Homi. Disconnect it there first, and then try again.",
    );
    expect((await world.as(house.adult, getMyTelegram)).linked).toBeNull();
    expect((await world.as(other.adult, getMyTelegram)).linked?.name).toBe(`@${ruth.username}`);
  });

  it("016 AC-1.8 a new account replaces the old one, which stops working", async () => {
    const before = await world.connect(house.adult);
    const now = await world.connect(house.adult);
    expect((await world.as(house.adult, getMyTelegram)).linked?.name).toBe(`@${now.username}`);
    await world.telegram.write(before, "milk, 2 breads and eggs");
    expect(world.last(before).text).toContain("שלום");
    expect((await world.contents(house.houseId)).items).toEqual([]);
  });

  it("016 AC-1.7 two people who open their links with one account at the same moment: one gets it", async () => {
    const account = world.person();
    const codes = [await world.codeFor(house.adult), await world.codeFor(house.admin)];
    const results = await Promise.all(
      codes.map((code) =>
        withVisitorTransaction(
          (tx) => openConnectLink(tx, { code, telegramUserId: account.id, telegramName: "@same" }),
          fixtures.db,
        ),
      ),
    );
    expect(results.map(({ result }) => result).sort()).toEqual(["linked", "taken"]);
  });
});

describe("when someone's link ends", () => {
  it("016 AC-5.5 turning it off stops every adult, and turning it on brings them back", async () => {
    const noa = await world.connect(house.adult);
    const asked = world.ai.requests.length;
    await world.as(house.admin, (tx) => setAssistant(tx, { on: false }));
    await world.telegram.write(noa, "milk, 2 breads and eggs");
    expect(world.last(noa).text).toContain("The assistant is off for your house");
    expect(world.ai.requests).toHaveLength(asked);
    expect((await world.contents(house.houseId)).items).toEqual([]);

    await world.as(house.admin, (tx) => setAssistant(tx, { on: true }));
    await world.telegram.write(noa, "milk, 2 breads and eggs");
    expect((await world.contents(house.houseId)).items).toHaveLength(3);
  });

  it("016 AC-5.5 leaving, being removed and deleting the house end it; what was added stays", async () => {
    const gone = await world.house("Link C");
    const adult = await world.connect(gone.adult);
    await world.telegram.write(adult, "I need to fix the sink");
    await world.as(gone.admin, (tx) => releaseMember(tx, gone.adult.memberId));
    const admin = await world.connect(gone.admin);
    await world.as(gone.admin, releaseHouse);
    const asked = world.ai.requests.length;
    for (const someone of [adult, admin]) {
      await world.telegram.write(someone, "milk, 2 breads and eggs");
      expect(world.last(someone).text).toContain("שלום");
    }
    expect(world.ai.requests).toHaveLength(asked);
    const { tasks, items } = await world.contents(gone.houseId);
    expect(tasks).toHaveLength(1);
    expect(items).toEqual([]);
    const { rows } = await sql<{ reason: string }>`
      select ended_reason as reason from assistant.telegram_links
      where house_id = ${gone.houseId} order by ended_at`.execute(fixtures.db);
    expect(rows.map(({ reason }) => reason)).toEqual(["removed", "house_deleted"]);
  });

  it("016 AC-5.5 a member who was removed without it is a stranger all the same", async () => {
    const gone = await world.house("Link D");
    const adult = await world.connect(gone.adult);
    await sql`update identity.members set removed_at = now(), removed_reason = 'removed'
              where id = ${gone.adult.memberId}`.execute(fixtures.db);
    await world.telegram.write(adult, "milk, 2 breads and eggs");
    expect(world.last(adult).text).toContain("שלום");
  });

  it("016 AC-5.5 nobody ends another adult's link but an admin of the house", async () => {
    for (const member of [house.adult, other.admin]) {
      await expect(
        world.as(member, (tx) => releaseMember(tx, house.admin.memberId)),
      ).rejects.toMatchObject({ code: "not_allowed" });
    }
    await expect(world.as(house.adult, releaseHouse)).rejects.toMatchObject({
      code: "not_allowed",
    });
  });
});

describe("erasing a person", () => {
  const about = async (houseId: string) => {
    const counts: Record<string, [number, number]> = {};
    for (const table of ASSISTANT_TABLES) {
      const { rows } = await sql<{ rows: number; entries: number }>`select
        (select count(*)::int from ${sql.table(table)} where house_id = ${houseId}) as rows,
        (select count(*)::int from platform.audit_log
         where house_id = ${houseId} and table_name = ${table}) as entries`.execute(fixtures.db);
      counts[table] = [rows[0]!.rows, rows[0]!.entries];
    }
    return counts;
  };

  it("016 AC-5.9 removes everything about their Telegram for good, and nobody else's", async () => {
    const mine = await world.house("Link E");
    const person = await world.connect(mine.adult);
    await world.telegram.write(person, "milk, 2 breads and eggs");
    await world.telegram.write(person, "שילמתי לאינסטלטור");
    for (const [rows, entries] of Object.values(await about(mine.houseId))) {
      expect(rows).toBeGreaterThan(0);
      expect(entries).toBeGreaterThan(0);
    }
    const others = await about(house.houseId);
    for (const member of [mine.adult, mine.admin]) {
      await expect(
        world.as(member, (tx) => eraseMember(tx, mine.adult.memberId)),
      ).rejects.toMatchObject({ code: "42501" });
    }
    await withSystemTransaction((tx) => eraseMember(tx, mine.adult.memberId), fixtures.db);
    const { "assistant.house_settings": setting, ...rest } = await about(mine.houseId);
    // That the house uses it isn't about the person.
    expect(setting![0]).toBe(1);
    for (const left of Object.values(rest)) expect(left).toEqual([0, 0]);
    expect(await about(house.houseId)).toEqual(others);
    // What they added is the house's.
    expect((await world.contents(mine.houseId)).items).toHaveLength(3);
  });
});
