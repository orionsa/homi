import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { FakePushService } from "@/lib/push/fake";
import {
  enqueue,
  getMySettings,
  registerDevice,
  removeDevice,
  sendDue,
  sendTest,
} from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T006: a person's devices (contracts/notifications-module.md
// `registerDevice`, `removeDevice`, `sendTest`, `getMySettings`; AC-1.3,
// AC-1.6, AC-1.7, AC-6.3).

const fixtures = new Fixtures();
let anna: TestMember;
let other: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A new adult in Anna's house, so each test has its own person and devices. */
const person = (name: string) => fixtures.memberWithLogin(anna.houseId, "adult", name);

/** A browser's subscription, made up at run time (never key-shaped text in the repository). */
function browser() {
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    keys: {
      p256dh: `B${randomBytes(64).toString("base64url")}`,
      auth: randomBytes(16).toString("base64url"),
    },
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131.0 Mobile Safari/537.36",
  };
}

type Device = { id: string; member_id: string; deleted_at: Date | null; label: string };

async function devicesAt(endpoint: string): Promise<Device[]> {
  const { rows } = await sql<Device>`
    select id, member_id, deleted_at, label from notifications.push_subscriptions
    where endpoint = ${endpoint} order by created_at`.execute(fixtures.db);
  return rows;
}

/** The person's test notifications, newest first. */
async function testsOf(member: TestMember) {
  const { rows } = await sql<{ id: string; sent_at: Date | null; deliver_after: Date | null }>`
    select id, sent_at, deliver_after from notifications.queue
    where member_id = ${member.memberId} and type = 'test' order by created_at desc`.execute(
    fixtures.db,
  );
  return rows;
}

const send = (member: TestMember, fake: FakePushService) =>
  sendDue(fixtures.db, { memberId: member.memberId, push: fake.push });

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Devices house");
  other = await fixtures.houseWithMember("Other devices house");
});

afterAll(() => fixtures.cleanUp());

describe("a person's devices", () => {
  it("008 AC-1.3 allowing saves this device and sends the test notification", async () => {
    const ben = await person("Ben");
    const phone = browser();
    const id = await as(ben, (tx) => registerDevice(tx, phone));

    expect(await devicesAt(phone.endpoint)).toEqual([
      expect.objectContaining({ id, member_id: ben.memberId, deleted_at: null, label: "Android" }),
    ]);
    const tests = await testsOf(ben);
    expect(tests).toHaveLength(1);
    expect(tests[0]!.deliver_after).not.toBeNull();

    const fake = new FakePushService();
    await send(ben, fake);
    const pushed = fake.to(phone.endpoint);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ title: expect.any(String), link: "/profile/notifications" });
  });

  it("008 AC-1.6 a person turns a device off and on and sees how many they have", async () => {
    const dana = await person("Dana");
    const phone = browser();
    const laptop = browser();
    const phoneId = await as(dana, (tx) => registerDevice(tx, phone));
    const laptopId = await as(dana, (tx) => registerDevice(tx, laptop));

    expect(await as(dana, (tx) => getMySettings(tx, phoneId))).toMatchObject({
      deviceCount: 2,
      thisDeviceOn: true,
    });

    await as(dana, (tx) => removeDevice(tx, phoneId));
    expect(await as(dana, (tx) => getMySettings(tx, phoneId))).toMatchObject({
      deviceCount: 1,
      thisDeviceOn: false,
    });
    // No cookie, or a made-up one: "this device" is off.
    expect(await as(dana, (tx) => getMySettings(tx, null))).toMatchObject({ thisDeviceOn: false });
    expect(await as(dana, (tx) => getMySettings(tx, "not-an-id"))).toMatchObject({
      thisDeviceOn: false,
    });

    // On again: the same row comes back.
    expect(await as(dana, (tx) => registerDevice(tx, phone))).toBe(phoneId);
    expect(await as(dana, (tx) => getMySettings(tx, phoneId))).toMatchObject({
      deviceCount: 2,
      thisDeviceOn: true,
    });

    // "Send a test" reaches only that device.
    const fake = new FakePushService();
    await send(dana, fake); // the tests from turning them on
    const test = new FakePushService();
    await as(dana, (tx) => sendTest(tx, laptopId));
    await send(dana, test);
    expect(test.to(laptop.endpoint)).toHaveLength(1);
    expect(test.to(phone.endpoint)).toEqual([]);
    expect((await testsOf(dana))[0]!.sent_at).not.toBeNull();
  });

  it("008 AC-1.7 every device of the person gets each notification", async () => {
    const eli = await person("Eli");
    const phone = browser();
    const laptop = browser();
    await as(eli, (tx) => registerDevice(tx, phone));
    await as(eli, (tx) => registerDevice(tx, laptop));
    await send(eli, new FakePushService()); // the two tests

    await as(anna, (tx) =>
      enqueue(tx, {
        houseId: anna.houseId,
        recipients: [eli.memberId],
        actorMemberId: anna.memberId,
        type: "task_asked",
        subject: { type: "task", id: randomUUID() },
        params: { title: "Water the plants" },
        link: "/tasks",
        actions: ["accept", "decline"],
      }),
    );
    const fake = new FakePushService();
    await send(eli, fake);
    expect(fake.to(phone.endpoint)).toHaveLength(1);
    expect(fake.to(laptop.endpoint)).toHaveLength(1);
  });

  it("008 AC-6.3 signing out turns off this device only", async () => {
    // The sign-out route calls removeDevice with this browser's device.
    const gil = await person("Gil");
    const phone = browser();
    const laptop = browser();
    const phoneId = await as(gil, (tx) => registerDevice(tx, phone));
    const laptopId = await as(gil, (tx) => registerDevice(tx, laptop));

    await as(gil, (tx) => removeDevice(tx, laptopId));
    expect((await devicesAt(laptop.endpoint))[0]!.deleted_at).not.toBeNull();
    expect((await devicesAt(phone.endpoint))[0]!.deleted_at).toBeNull();
    expect(await as(gil, (tx) => getMySettings(tx, phoneId))).toMatchObject({
      deviceCount: 1,
      thisDeviceOn: true,
    });
    // Turning it off twice: it's already off.
    await expect(as(gil, (tx) => removeDevice(tx, laptopId))).rejects.toEqual(
      expect.objectContaining({ name: "NotificationError", code: "not-found" }),
    );
  });

  it("registering the same endpoint again restores it", async () => {
    const hila = await person("Hila");
    const phone = browser();
    const id = await as(hila, (tx) => registerDevice(tx, phone));
    // Again while on: the same row, keys updated.
    const newKeys = browser().keys;
    expect(await as(hila, (tx) => registerDevice(tx, { ...phone, keys: newKeys }))).toBe(id);
    await as(hila, (tx) => removeDevice(tx, id));
    expect(await as(hila, (tx) => registerDevice(tx, { ...phone, keys: newKeys }))).toBe(id);
    expect(await devicesAt(phone.endpoint)).toEqual([
      expect.objectContaining({ id, deleted_at: null }),
    ]);
  });

  it("another member's device can't be removed or tested", async () => {
    const ido = await person("Ido");
    const yael = await person("Yael");
    const id = await as(ido, (tx) => registerDevice(tx, browser()));
    const refused = expect.objectContaining({ name: "NotificationError", code: "not-found" });
    await expect(as(yael, (tx) => removeDevice(tx, id))).rejects.toEqual(refused);
    await expect(as(yael, (tx) => sendTest(tx, id))).rejects.toEqual(refused);
    await expect(as(other, (tx) => removeDevice(tx, id))).rejects.toEqual(refused);
    expect(await as(yael, (tx) => getMySettings(tx, id))).toMatchObject({
      deviceCount: 0,
      thisDeviceOn: false,
    });
    expect(await as(ido, (tx) => getMySettings(tx, id))).toMatchObject({ thisDeviceOn: true });
  });

  it("one browser used by two accounts follows whoever allowed notifications last", async () => {
    const lior = await person("Lior");
    const noa = await person("Noa");
    const shared = browser();
    const liorDevice = await as(lior, (tx) => registerDevice(tx, shared));
    const noaDevice = await as(noa, (tx) => registerDevice(tx, shared));
    expect(noaDevice).not.toBe(liorDevice);
    const rows = await devicesAt(shared.endpoint);
    expect(rows.find((row) => row.id === liorDevice)!.deleted_at).not.toBeNull();
    expect(rows.find((row) => row.id === noaDevice)!.deleted_at).toBeNull();

    // The address alone isn't enough: without the browser's keys nothing is taken.
    const stranger = await person("Stranger");
    await expect(
      as(stranger, (tx) => registerDevice(tx, { ...shared, keys: browser().keys })),
    ).rejects.toEqual(expect.objectContaining({ name: "NotificationError", code: "changed" }));
    expect((await devicesAt(shared.endpoint)).find((row) => row.id === noaDevice)!.deleted_at).toBe(
      null,
    );
  });

  it("a device address that isn't a known push service is refused", async () => {
    const tal = await person("Tal");
    await expect(
      as(tal, (tx) => registerDevice(tx, { ...browser(), endpoint: "https://example.com/push/1" })),
    ).rejects.toThrow();
  });
});
