import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { attachmentPhotoPath, PHOTOS_BUCKET } from "@/lib/photos/paths";
import { readPhoto, uploadPhoto } from "@/lib/photos/storage";
import {
  addPhoto,
  createEvent,
  createTask,
  deleteTask,
  getEvent,
  getTask,
  MAX_PHOTOS,
  removePhoto,
  restorePhoto,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 007, T016: photos on tasks and events (AC-7.3, AC-7.4, AC-7.5; research
// R8), stored in the real bucket with each member's own session, the way the
// app does.

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;
let memberB: TestMember;
let storage: { adult: SupabaseClient; partner: SupabaseClient; memberB: SupabaseClient };
let signedOut: SupabaseClient;

const webp = (bytes = 1000) => new Blob([new Uint8Array(bytes)], { type: "image/webp" });

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

async function clientFor(member: TestMember): Promise<SupabaseClient> {
  const token = await signIn(member);
  return createClient(inject("supabaseUrl"), inject("anonKey"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const pathOf = async (photoId: string) =>
  (
    await sql<{ path: string }>`
      select path from tasks.task_photos where id = ${photoId}
      union all select path from tasks.event_photos where id = ${photoId}`.execute(fixtures.db)
  ).rows[0]!.path;

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Task photos A");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Task photos partner");
  memberB = await fixtures.houseWithMember("Task photos B");
  storage = {
    adult: await clientFor(adult),
    partner: await clientFor(partner),
    memberB: await clientFor(memberB),
  };
  signedOut = createClient(inject("supabaseUrl"), inject("anonKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
});

afterAll(async () => {
  // Test files are removed with full access (members may never delete one).
  const admin = createClient(inject("supabaseUrl"), inject("serviceRoleKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stored = await sql<{ name: string }>`
    select name from storage.objects
    where bucket_id = 'photos' and (name like ${`${adult.houseId}/%`} or name like ${`${memberB.houseId}/%`})`.execute(
    fixtures.db,
  );
  if (stored.rows.length > 0) {
    await admin.storage.from(PHOTOS_BUCKET).remove(stored.rows.map((row) => row.name));
  }
  await fixtures.cleanUp();
});

describe("photos on tasks and events (AC-7.3, AC-7.4)", () => {
  it("007 AC-7.3 up to 10 photos on a task or an event", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Fix the sink" }));
    const first = await as(adult, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.adult));
    // The file is in the bucket under the task, and the other adult sees it.
    const path = await pathOf(first);
    expect(path).toMatch(new RegExp(`^${adult.houseId}/tasks/${task}/[0-9a-f-]{36}\\.webp$`));
    expect((await readPhoto(path, storage.partner))?.size).toBe(1000);
    for (let n = 2; n <= MAX_PHOTOS; n += 1) {
      await as(partner, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.partner));
    }
    const { photos } = await as(adult, (tx) => getTask(tx, task));
    expect(photos).toHaveLength(10);
    expect(photos[0]!.id).toBe(first);

    await expect(
      as(adult, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.adult)),
    ).rejects.toMatchObject({ code: "too-many-photos" });

    const event = await as(adult, (tx) =>
      createEvent(tx, { title: "Holiday meal", kind: "all_day", date: "2027-01-01" }),
    );
    await as(adult, (tx) => addPhoto(tx, { eventId: event }, webp(), storage.adult));
    expect((await as(partner, (tx) => getEvent(tx, event))).photos).toHaveLength(1);
  });

  it("007 AC-7.3 only WebP or JPEG under 300 KB, on a task that isn't deleted", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Checks" }));
    await expect(
      as(adult, (tx) =>
        addPhoto(tx, { taskId: task }, new Blob(["x"], { type: "image/png" }), storage.adult),
      ),
    ).rejects.toThrow();
    await expect(
      as(adult, (tx) => addPhoto(tx, { taskId: task }, webp(300 * 1024 + 1), storage.adult)),
    ).rejects.toThrow();
    await as(adult, (tx) => deleteTask(tx, task));
    await expect(
      as(adult, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.adult)),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("007 AC-7.4 removing a photo hides it and undo brings it back", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Broken tap" }));
    const photo = await as(adult, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.adult));
    // Any adult may remove it, not only the one who added it.
    await as(partner, (tx) => removePhoto(tx, photo));
    expect((await as(adult, (tx) => getTask(tx, task))).photos).toEqual([]);
    // The file stays.
    expect(await readPhoto(await pathOf(photo), storage.adult)).not.toBeNull();
    await expect(as(partner, (tx) => removePhoto(tx, photo))).rejects.toMatchObject({
      code: "not-found",
    });

    await as(partner, (tx) => restorePhoto(tx, photo));
    expect((await as(adult, (tx) => getTask(tx, task))).photos.map(({ id }) => id)).toEqual([
      photo,
    ]);

    const event = await as(adult, (tx) =>
      createEvent(tx, { title: "Party", kind: "all_day", date: "2027-02-01" }),
    );
    const onEvent = await as(adult, (tx) =>
      addPhoto(tx, { eventId: event }, webp(), storage.adult),
    );
    await as(adult, (tx) => removePhoto(tx, onEvent));
    expect((await as(adult, (tx) => getEvent(tx, event))).photos).toEqual([]);
    await as(adult, (tx) => restorePhoto(tx, onEvent));
    expect((await as(adult, (tx) => getEvent(tx, event))).photos).toHaveLength(1);
  });
});

describe("photos stay in the house (AC-7.5)", () => {
  it("007 AC-7.5 House B and a signed-out client can't read or upload House A's task and event photos", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Private" }));
    const event = await as(adult, (tx) =>
      createEvent(tx, { title: "Private event", kind: "all_day", date: "2027-03-01" }),
    );
    const onTask = await pathOf(
      await as(adult, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.adult)),
    );
    const onEvent = await pathOf(
      await as(adult, (tx) => addPhoto(tx, { eventId: event }, webp(), storage.adult)),
    );

    for (const path of [onTask, onEvent]) {
      expect(await readPhoto(path, storage.memberB)).toBeNull();
      expect(await readPhoto(path, signedOut)).toBeNull();
    }
    const listed = await storage.memberB.storage
      .from(PHOTOS_BUCKET)
      .list(`${adult.houseId}/tasks/${task}`);
    expect(listed.data ?? []).toEqual([]);

    // Uploading straight into House A's folders is refused too.
    for (const owner of [{ taskId: task }, { eventId: event }]) {
      const path = attachmentPhotoPath(adult.houseId, owner, "image/webp", crypto.randomUUID());
      await expect(uploadPhoto(path, webp(), storage.memberB)).rejects.toThrow();
      await expect(uploadPhoto(path, webp(), signedOut)).rejects.toThrow();
    }
    // And through the module: House B's member doesn't find the task.
    await expect(
      as(memberB, (tx) => addPhoto(tx, { taskId: task }, webp(), storage.memberB)),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("007 AC-7.5 no upload under a task that doesn't exist or is deleted, even in your own house", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Gone" }));
    await as(adult, (tx) => deleteTask(tx, task));
    const deletedPath = attachmentPhotoPath(
      adult.houseId,
      { taskId: task },
      "image/webp",
      crypto.randomUUID(),
    );
    await expect(uploadPhoto(deletedPath, webp(), storage.adult)).rejects.toThrow();
    const unknownPath = attachmentPhotoPath(
      adult.houseId,
      { taskId: crypto.randomUUID() },
      "image/webp",
      crypto.randomUUID(),
    );
    await expect(uploadPhoto(unknownPath, webp(), storage.adult)).rejects.toThrow();
  });
});
