import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { addItem, setUpHouseShopping } from "@/modules/shopping";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 005, T003 (AC-8.2; research R2): a change to a house's shopping list is
// announced on that house's private Realtime channel, and only its members
// receive it. This runs against the local Supabase's real Realtime server.

const fixtures = new Fixtures();
let adultA: TestMember;
let partnerA: TestMember;
let adminB: TestMember;
let tripA: string;
let listA: string;

/** How long to wait for a message that should come, and for one that shouldn't. */
const ARRIVES_WITHIN = 5000;
const QUIET_FOR = 2500;

type Heard = { listId: string; tripId: string };
type Listener = { client: SupabaseClient; channel: RealtimeChannel; heard: Heard[] };
const listeners: Listener[] = [];

function client(): SupabaseClient {
  return createClient(inject("supabaseUrl"), inject("anonKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * A phone listening on `shopping:<house>`: signed in as the member, or signed
 * out, on the private channel (as the app does) or a public one of the same
 * name. Resolves once joined; a refused join resolves too, hearing nothing.
 */
async function listen(
  houseId: string,
  as: TestMember | null,
  { isPrivate = true }: { isPrivate?: boolean } = {},
): Promise<Listener> {
  const supabase = client();
  if (as) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: as.email,
      password: as.password,
    });
    if (error) throw error;
    await supabase.realtime.setAuth(data.session.access_token);
  }
  const heard: Heard[] = [];
  const channel = supabase.channel(`shopping:${houseId}`, { config: { private: isPrivate } });
  channel.on("broadcast", { event: "changed" }, ({ payload }) => {
    heard.push({ listId: payload.list_id, tripId: payload.trip_id });
  });
  await new Promise<void>((resolve) => {
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED" && status !== "CHANNEL_ERROR" && status !== "TIMED_OUT") return;
      resolve();
    });
  });
  const listener = { client: supabase, channel, heard };
  listeners.push(listener);
  return listener;
}

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

async function until(check: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
}

const quiet = () => new Promise((resolve) => setTimeout(resolve, QUIET_FOR));

beforeAll(async () => {
  requireSupabaseApi();
  adultA = await fixtures.moneyHouse("Live house A");
  partnerA = await fixtures.memberWithLogin(adultA.houseId, "adult", "Live partner");
  adminB = await fixtures.moneyHouse("Live house B");
  await as(adultA, (tx) => setUpHouseShopping(tx));
  const { rows } = await sql<{ list_id: string; id: string }>`
    select t.list_id, t.id from shopping.trips t
    join shopping.lists l on l.id = t.list_id
    where l.house_id = ${adultA.houseId} and l.is_main and t.finished_at is null`.execute(
    fixtures.db,
  );
  ({ list_id: listA, id: tripA } = rows[0]!);
});

afterEach(async () => {
  for (const listener of listeners.splice(0)) {
    await listener.client.removeAllChannels();
  }
});

afterAll(() => fixtures.cleanUp());

describe("live updates (research R2)", () => {
  it("005 AC-8.2 only House A's members receive House A's list changes", async () => {
    const adult = await listen(adultA.houseId, adultA);
    const otherHouse = await listen(adultA.houseId, adminB);
    const signedOut = await listen(adultA.houseId, null);
    const signedOutPublic = await listen(adultA.houseId, null, { isPrivate: false });
    const otherHousePublic = await listen(adultA.houseId, adminB, { isPrivate: false });

    await as(adultA, (tx) => addItem(tx, { tripId: tripA, name: "Live milk" }));

    await until(() => adult.heard.length > 0, ARRIVES_WITHIN);
    // Only which list and trip changed: nothing else travels.
    expect(adult.heard).toEqual([{ listId: listA, tripId: tripA }]);
    await quiet();
    expect(otherHouse.heard).toEqual([]);
    expect(signedOut.heard).toEqual([]);
    expect(signedOutPublic.heard).toEqual([]);
    expect(otherHousePublic.heard).toEqual([]);
  });

  it("005 AC-8.2 a change that is rolled back is never announced", async () => {
    const adult = await listen(adultA.houseId, adultA);
    await expect(
      as(adultA, async (tx) => {
        await addItem(tx, { tripId: tripA, name: "Never added" });
        throw new Error("roll back");
      }),
    ).rejects.toThrow("roll back");
    await quiet();
    expect(adult.heard).toEqual([]);
  });

  it("005 AC-8.2 nobody can send on a house's channel from a phone", async () => {
    const adult = await listen(adultA.houseId, adultA);
    const sender = await listen(adultA.houseId, partnerA);
    await sender.channel.send({
      type: "broadcast",
      event: "changed",
      payload: { list_id: listA, trip_id: tripA },
    });
    await quiet();
    expect(adult.heard).toEqual([]);
  });

  it("005 AC-8.2 a member removed while listening is cut off when their sign-in is renewed", async () => {
    const partner = await listen(adultA.houseId, partnerA);
    await as(adultA, (tx) => addItem(tx, { tripId: tripA, name: "Before leaving" }));
    await until(() => partner.heard.length > 0, ARRIVES_WITHIN);
    expect(partner.heard).toHaveLength(1);

    await sql`
      update identity.members set removed_at = now(), removed_reason = 'removed'
      where id = ${partnerA.memberId}`.execute(fixtures.db);
    // Realtime checks who may listen when a phone joins and when its sign-in
    // is renewed, not on every message: until then the phone still hears
    // "list X changed" (ids only; it can't read the list).
    await as(adultA, (tx) => addItem(tx, { tripId: tripA, name: "Right after leaving" }));
    await until(() => partner.heard.length > 1, ARRIVES_WITHIN);
    expect(partner.heard).toHaveLength(2);

    // The browser client renews the sign-in on its own before it expires.
    const { data } = await partner.client.auth.refreshSession();
    await partner.client.realtime.setAuth(data.session!.access_token);
    await until(() => partner.channel.state === "closed", ARRIVES_WITHIN);
    await as(adultA, (tx) => addItem(tx, { tripId: tripA, name: "After renewal" }));
    await quiet();
    expect(partner.heard).toHaveLength(2);
    expect(partner.channel.state).toBe("closed");
  });
});
