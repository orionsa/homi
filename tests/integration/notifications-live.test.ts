import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from "vitest";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Decision #92 (the product owner, 2026-12-19): the bell and the
// notifications list update live. A notification added, read or removed is
// announced on its person's private Realtime channel, with its id only, and
// only that person receives it. This runs against the local Supabase's real
// Realtime server, like tests/integration/realtime.test.ts.

const fixtures = new Fixtures();
let anna: TestMember;
let ben: TestMember;
let other: TestMember;

const ARRIVES_WITHIN = 5000;
const QUIET_FOR = 2500;

type JoinStatus = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT";
type Listener = {
  client: SupabaseClient;
  channel: RealtimeChannel;
  heard: string[];
  status: JoinStatus;
};
const listeners: Listener[] = [];

/** A browser listening on `notifications:<member>`, signed in as `as` (or signed out). */
async function listen(
  memberId: string,
  as: Pick<TestMember, "email" | "password"> | null,
): Promise<Listener> {
  const supabase = createClient(inject("supabaseUrl"), inject("anonKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (as) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: as.email,
      password: as.password,
    });
    if (error) throw error;
    await supabase.realtime.setAuth(data.session.access_token);
  }
  const heard: string[] = [];
  const channel = supabase.channel(`notifications:${memberId}`, { config: { private: true } });
  channel.on("broadcast", { event: "changed" }, ({ payload }) => heard.push(payload.id));
  const status = await new Promise<JoinStatus>((resolve) => {
    channel.subscribe((state) => {
      if (state === "SUBSCRIBED" || state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
        resolve(state);
      }
    });
  });
  const listener = { client: supabase, channel, heard, status };
  listeners.push(listener);
  return listener;
}

async function until(check: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
}

/** A notification for `member`, as the jobs add them. */
async function notify(member: TestMember): Promise<string> {
  const { rows } = await sql<{ id: string }>`
    insert into notifications.queue (house_id, member_id, type, link, params)
    values (${member.houseId}, ${member.memberId}, 'task_asked', '/tasks', '{}')
    returning id`.execute(fixtures.db);
  return rows[0]!.id;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.moneyHouse("Live bell house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Live bell Ben");
  other = await fixtures.moneyHouse("Other live bell house");
});

afterEach(async () => {
  for (const listener of listeners.splice(0)) await listener.client.removeAllChannels();
});

afterAll(() => fixtures.cleanUp());

describe("the bell and list update live (decision #92)", () => {
  it("decision 92 only the person receives their notifications' changes, ids only", async () => {
    const own = await listen(anna.memberId, anna);
    const housemate = await listen(anna.memberId, ben);
    const otherHouse = await listen(anna.memberId, other);
    const signedOut = await listen(anna.memberId, null);
    expect(own.status).toBe("SUBSCRIBED");
    expect(housemate.status).toBe("CHANNEL_ERROR");
    expect(otherHouse.status).toBe("CHANNEL_ERROR");
    expect(signedOut.status).toBe("CHANNEL_ERROR");

    const id = await notify(anna);
    await until(() => own.heard.length > 0, ARRIVES_WITHIN);
    expect(own.heard).toEqual([id]);

    // Read in another browser: announced too, so this one's bell clears.
    await sql`update notifications.queue set read_at = now() where id = ${id}`.execute(fixtures.db);
    await until(() => own.heard.length > 1, ARRIVES_WITHIN);
    expect(own.heard).toEqual([id, id]);

    // The sender's bookkeeping isn't announced.
    await sql`update notifications.queue set sent_at = now() where id = ${id}`.execute(fixtures.db);
    await new Promise((resolve) => setTimeout(resolve, QUIET_FOR));
    expect(own.heard).toEqual([id, id]);
    expect(housemate.heard).toEqual([]);
  });
});
